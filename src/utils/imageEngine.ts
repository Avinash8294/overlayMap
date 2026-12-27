import * as pdfjsLib from 'pdfjs-dist';
import type { ImageSizeLimit } from '../types';

// Configure PDF.js worker for Vite + Capacitor
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export interface ImageDimensions {
  width: number;
  height: number;
}

export async function getImageDimensions(blob: Blob): Promise<ImageDimensions> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob);
      const dims = { width: bmp.width, height: bmp.height };
      bmp.close();
      return dims;
    } catch {
      // Fallback to HTMLImageElement (e.g., SVG or unsupported bitmap)
    }
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const dims = { width: img.naturalWidth || img.width, height: img.naturalHeight || img.height };
      URL.revokeObjectURL(url);
      resolve(dims);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to decode image dimensions'));
    };
    img.src = url;
  });
}

/**
 * Processes an imported image with NO size restriction when limit === 'unlimited' (default).
 * Preserves original full-resolution Blob and dimensions for large images.
 */
export async function processImageWithLimit(
  fileBlob: Blob,
  limit: ImageSizeLimit
): Promise<{ blob: Blob; width: number; height: number }> {
  const dims = await getImageDimensions(fileBlob);

  // Unrestricted mode: return original Blob untouched — supports arbitrarily large images!
  if (limit === 'unlimited') {
    return { blob: fileBlob, width: dims.width, height: dims.height };
  }

  const maxPixels = parseInt(limit, 10) * 1_000_000;
  const currentPixels = dims.width * dims.height;
  if (!Number.isFinite(maxPixels) || currentPixels <= maxPixels) {
    return { blob: fileBlob, width: dims.width, height: dims.height };
  }

  const scale = Math.sqrt(maxPixels / currentPixels);
  const targetW = Math.max(1, Math.round(dims.width * scale));
  const targetH = Math.max(1, Math.round(dims.height * scale));

  const bmp = await createImageBitmap(fileBlob);
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bmp.close();
    return { blob: fileBlob, width: dims.width, height: dims.height };
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, targetW, targetH);
  bmp.close();

  const outMime = fileBlob.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
  const outBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode scaled image'))),
      outMime,
      0.92
    );
  });

  return { blob: outBlob, width: targetW, height: targetH };
}

export async function loadPdfDocument(file: File | Blob) {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  return loadingTask.promise;
}

export async function renderPdfPageToBlob(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  renderScale = 3.0,
  limit: ImageSizeLimit = 'unlimited'
): Promise<{ blob: Blob; width: number; height: number }> {
  const page = await pdfDoc.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1.0 });

  let effectiveScale = renderScale;
  if (limit !== 'unlimited') {
    const maxPixels = parseInt(limit, 10) * 1_000_000;
    const desiredPixels = baseViewport.width * renderScale * (baseViewport.height * renderScale);
    if (desiredPixels > maxPixels) {
      effectiveScale = Math.sqrt(maxPixels / (baseViewport.width * baseViewport.height));
    }
  }

  const viewport = page.getViewport({ scale: effectiveScale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  await page.render({ canvasContext: ctx, viewport, canvas }).promise;

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to render PDF page'))),
      'image/png'
    );
  });

  return { blob, width: canvas.width, height: canvas.height };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
