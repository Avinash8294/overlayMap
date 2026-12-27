import L from 'leaflet';
import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import type { OverlayWithBlob } from '../types';
import { computeRotatedCorners } from './geoMath';
import { getCachedTile, putCachedTile, resolveTileUrl } from './tileCache';

export interface ExportRenderOptions {
  dpiScale: number; // 1 = ~72 DPI, 2 = ~150 DPI, 3 = ~225 DPI, 4 = ~300 DPI
  jpegQuality: number; // 0.5..1.0
  opacity: number; // 0..1
  title?: string;
  layerId?: string;
  urlTemplate?: string;
}

const SATELLITE_URL = 'https://mt{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}';
const SATELLITE_LAYER_ID = 'google_satellite';

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

async function loadTileImage(
  urlTemplate: string,
  layerId: string,
  x: number,
  y: number,
  z: number
): Promise<HTMLImageElement | null> {
  const key = `${layerId}/${z}/${x}/${y}`;
  try {
    const cached = await getCachedTile(key);
    if (cached) {
      return await loadImageFromBlob(cached.blob);
    }
    const url = resolveTileUrl(urlTemplate, x, y, z);
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    await putCachedTile(key, blob);
    return await loadImageFromBlob(blob);
  } catch {
    return null;
  }
}

function latLngToWorldPixel(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const scale = 256 * Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * scale;
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

/**
 * Renders a geographic bounding box at the given zoom with tiles + active overlays
 * onto an offscreen canvas with configurable DPI scale and overlay opacity.
 */
async function renderBoundsToCanvas(
  bounds: { north: number; south: number; east: number; west: number },
  zoom: number,
  overlays: OverlayWithBlob[],
  options: ExportRenderOptions
): Promise<HTMLCanvasElement> {
  const urlTemplate = options.urlTemplate || SATELLITE_URL;
  const layerId = options.layerId || SATELLITE_LAYER_ID;

  const pNW = latLngToWorldPixel(bounds.north, bounds.west, zoom);
  const pSE = latLngToWorldPixel(bounds.south, bounds.east, zoom);
  const baseW = Math.max(64, Math.abs(pSE.x - pNW.x));
  const baseH = Math.max(64, Math.abs(pSE.y - pNW.y));

  // Cap absolute canvas dimensions to avoid crashing mobile WebView memory
  const MAX_DIM = 4096;
  const rawScale = Math.max(1, Math.min(4, options.dpiScale));
  const effScale = Math.min(rawScale, MAX_DIM / baseW, MAX_DIM / baseH);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(baseW * effScale));
  canvas.height = Math.max(1, Math.round(baseH * effScale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.fillStyle = '#1a231b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const tileSize = 256;
  const minTx = Math.floor(pNW.x / tileSize);
  const maxTx = Math.floor(pSE.x / tileSize);
  const minTy = Math.floor(pNW.y / tileSize);
  const maxTy = Math.floor(pSE.y / tileSize);
  const maxTileIdx = Math.pow(2, zoom) - 1;

  const tileTasks: Promise<void>[] = [];
  for (let tx = minTx; tx <= maxTx; tx++) {
    for (let ty = minTy; ty <= maxTy; ty++) {
      if (tx < 0 || ty < 0 || tx > maxTileIdx || ty > maxTileIdx) continue;
      const dx = (tx * tileSize - pNW.x) * effScale;
      const dy = (ty * tileSize - pNW.y) * effScale;
      tileTasks.push(
        loadTileImage(urlTemplate, layerId, tx, ty, zoom).then((img) => {
          if (img) ctx.drawImage(img, dx, dy, tileSize * effScale, tileSize * effScale);
        })
      );
    }
  }
  await Promise.all(tileTasks);

  // Composite rotated overlays at exact opacity
  for (const ov of overlays) {
    try {
      const img = await loadImageFromBlob(ov.imageBlob);
      const { topLeft, topRight, bottomLeft } = computeRotatedCorners(ov.latLonBox);
      const cLat = (ov.latLonBox.north + ov.latLonBox.south) / 2;
      const cLng = (ov.latLonBox.east + ov.latLonBox.west) / 2;

      const cP = latLngToWorldPixel(cLat, cLng, zoom);
      const tlP = latLngToWorldPixel(topLeft.lat, topLeft.lng, zoom);
      const trP = latLngToWorldPixel(topRight.lat, topRight.lng, zoom);
      const blP = latLngToWorldPixel(bottomLeft.lat, bottomLeft.lng, zoom);

      const widthPx = Math.hypot(trP.x - tlP.x, trP.y - tlP.y) * effScale;
      const heightPx = Math.hypot(blP.x - tlP.x, blP.y - tlP.y) * effScale;
      const angleRad = Math.atan2(trP.y - tlP.y, trP.x - tlP.x);

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, options.opacity));
      ctx.translate((cP.x - pNW.x) * effScale, (cP.y - pNW.y) * effScale);
      ctx.rotate(angleRad);
      ctx.drawImage(img, -widthPx / 2, -heightPx / 2, widthPx, heightPx);
      ctx.restore();
    } catch {
      // Skip overlay if decoding fails
    }
  }

  return canvas;
}

function canvasToPdfBlob(
  canvas: HTMLCanvasElement,
  bounds: { north: number; south: number; east: number; west: number },
  zoom: number,
  overlays: OverlayWithBlob[],
  options: ExportRenderOptions
): Blob {
  const isLandscape = canvas.width >= canvas.height;
  const pdf = new jsPDF({
    orientation: isLandscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 8;
  const headerH = 12;
  const footerH = 10;

  const availW = pageW - margin * 2;
  const availH = pageH - margin * 2 - headerH - footerH;
  const imgAspect = canvas.width / canvas.height;
  let drawW = availW;
  let drawH = drawW / imgAspect;
  if (drawH > availH) {
    drawH = availH;
    drawW = drawH * imgAspect;
  }
  const offsetX = margin + (availW - drawW) / 2;
  const offsetY = margin + headerH + (availH - drawH) / 2;

  const title = options.title || 'LayerMap Export';
  pdf.setFontSize(12);
  pdf.setTextColor(27, 94, 32);
  pdf.text(title, margin, margin + 5);
  pdf.setFontSize(8);
  pdf.setTextColor(80, 80, 80);
  pdf.text(
    `Satellite Export • ${options.dpiScale}x DPI • Quality ${Math.round(
      options.jpegQuality * 100
    )}% • Opacity ${Math.round(options.opacity * 100)}% • Zoom ${zoom}`,
    margin,
    margin + 9.5
  );

  const imgDataUrl = canvas.toDataURL('image/jpeg', Math.max(0.5, Math.min(1, options.jpegQuality)));
  pdf.addImage(imgDataUrl, 'JPEG', offsetX, offsetY, drawW, drawH);

  const cLat = (bounds.north + bounds.south) / 2;
  const cLng = (bounds.east + bounds.west) / 2;
  pdf.setFontSize(7.5);
  pdf.setTextColor(100, 100, 100);
  pdf.text(
    `Center: ${cLat.toFixed(6)}, ${cLng.toFixed(6)} | Overlays: ${
      overlays.map((o) => o.name).join(', ') || 'None'
    }`,
    margin,
    pageH - margin + 2
  );

  return pdf.output('blob');
}

export async function exportBoundsToPdf(
  bounds: { north: number; south: number; east: number; west: number },
  zoom: number,
  overlays: OverlayWithBlob[],
  options: ExportRenderOptions
): Promise<Blob> {
  const canvas = await renderBoundsToCanvas(bounds, zoom, overlays, options);
  return canvasToPdfBlob(canvas, bounds, zoom, overlays, options);
}

export async function exportBoundsToKmz(
  bounds: { north: number; south: number; east: number; west: number },
  zoom: number,
  overlays: OverlayWithBlob[],
  options: ExportRenderOptions
): Promise<Blob> {
  const canvas = await renderBoundsToCanvas(bounds, zoom, overlays, options);
  const jpgBlob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode image'))),
      'image/jpeg',
      Math.max(0.5, Math.min(1, options.jpegQuality))
    )
  );

  const title = options.title || 'LayerMap Offline Export';
  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <GroundOverlay>
    <name><![CDATA[${title}]]></name>
    <description><![CDATA[Exported by LayerMap (Zoom ${zoom}, Quality ${Math.round(
      options.jpegQuality * 100
    )}%)]]></description>
    <Icon>
      <href>images/map_export.jpg</href>
    </Icon>
    <LatLonBox>
      <north>${bounds.north}</north>
      <south>${bounds.south}</south>
      <east>${bounds.east}</east>
      <west>${bounds.west}</west>
      <rotation>0</rotation>
    </LatLonBox>
  </GroundOverlay>
</kml>`;

  const zip = new JSZip();
  zip.file('doc.kml', kml);
  zip.file('images/map_export.jpg', jpgBlob);
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

export async function exportSatelliteMapToPdf(
  map: L.Map,
  overlays: OverlayWithBlob[],
  options: ExportRenderOptions
): Promise<Blob> {
  const b = map.getBounds();
  const bounds = {
    north: b.getNorth(),
    south: b.getSouth(),
    east: b.getEast(),
    west: b.getWest(),
  };
  return exportBoundsToPdf(bounds, Math.round(map.getZoom()), overlays, options);
}

export async function exportSatelliteMapToKmz(
  map: L.Map,
  overlays: OverlayWithBlob[],
  options: ExportRenderOptions
): Promise<Blob> {
  const b = map.getBounds();
  const bounds = {
    north: b.getNorth(),
    south: b.getSouth(),
    east: b.getEast(),
    west: b.getWest(),
  };
  return exportBoundsToKmz(bounds, Math.round(map.getZoom()), overlays, options);
}
