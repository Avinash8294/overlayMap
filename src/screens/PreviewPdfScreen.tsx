import { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Crop } from 'lucide-react';
import type { ImageSizeLimit } from '../types';
import { loadPdfDocument, renderPdfPageToBlob } from '../utils/imageEngine';

interface PreviewPdfScreenProps {
  pdfFile: File;
  importSizeLimit: ImageSizeLimit;
  onSelectPage: (
    blob: Blob,
    width: number,
    height: number,
    suggestedName: string,
    openCrop?: boolean
  ) => void;
  onCancel: () => void;
}

export function PreviewPdfScreen({
  pdfFile,
  importSizeLimit,
  onSelectPage,
  onCancel,
}: PreviewPdfScreenProps) {
  const [numPages, setNumPages] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [dpiScale, setDpiScale] = useState(3.0);
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pdfDocRef = useRef<Awaited<ReturnType<typeof loadPdfDocument>> | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    loadPdfDocument(pdfFile)
      .then((doc) => {
        if (cancelled) return;
        pdfDocRef.current = doc;
        setNumPages(doc.numPages);
        setPageNumber(1);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err?.message || 'Failed to load PDF');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pdfFile]);

  useEffect(() => {
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || numPages === 0) return;

    let cancelled = false;
    doc.getPage(pageNumber).then((page) => {
      if (cancelled) return;
      const viewport = page.getViewport({ scale: 1.2 });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      page.render({ canvasContext: ctx, viewport, canvas });
    });

    return () => {
      cancelled = true;
    };
  }, [pageNumber, numPages]);

  const handleConfirm = async (openCrop = false) => {
    const doc = pdfDocRef.current;
    if (!doc) return;
    setRendering(true);
    try {
      const res = await renderPdfPageToBlob(doc, pageNumber, dpiScale, importSizeLimit);
      const baseName = pdfFile.name.replace(/\.pdf$/i, '');
      const suggested = numPages > 1 ? `${baseName} (p.${pageNumber})` : baseName;
      onSelectPage(res.blob, res.width, res.height, suggested, openCrop);
    } catch (err: any) {
      alert(err?.message || 'Failed to render PDF page');
    } finally {
      setRendering(false);
    }
  };

  return (
    <div className="screen-body">
      <div className="container">
        <div className="card">
          <div style={{ fontWeight: 700, fontSize: 16 }}>{pdfFile.name}</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            Select which PDF page to convert to an overlay image.
          </div>

          <div style={{ marginTop: 12 }}>
            <label style={{ fontSize: 13, fontWeight: 600 }}>Render Quality (No Size Cap):</label>
            <select
              className="input"
              style={{ marginTop: 6 }}
              value={dpiScale}
              onChange={(e) => setDpiScale(parseFloat(e.target.value))}
            >
              <option value={2.0}>Standard High (2x)</option>
              <option value={3.0}>Ultra High (3x — Recommended)</option>
              <option value={4.0}>Maximum Detail (4x)</option>
            </select>
          </div>
        </div>

        {loading && <div className="card">Loading PDF...</div>}
        {error && (
          <div className="card" style={{ color: 'var(--danger)' }}>
            {error}
          </div>
        )}

        {!loading && !error && (
          <>
            <div
              className="card"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <button
                  className="btn btn-outline btn-sm"
                  disabled={pageNumber <= 1}
                  onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={16} /> Prev
                </button>
                <span style={{ fontWeight: 600, fontSize: 14 }}>
                  Page {pageNumber} of {numPages}
                </span>
                <button
                  className="btn btn-outline btn-sm"
                  disabled={pageNumber >= numPages}
                  onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
                >
                  Next <ChevronRight size={16} />
                </button>
              </div>

              <canvas
                ref={canvasRef}
                style={{
                  maxWidth: '100%',
                  height: 'auto',
                  border: '1px solid var(--border)',
                  borderRadius: 6,
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button className="btn btn-outline" onClick={onCancel}>
                Cancel
              </button>
              <button
                className="btn btn-outline"
                disabled={rendering}
                onClick={() => handleConfirm(true)}
              >
                <Crop size={18} /> {rendering ? 'Rendering...' : 'Crop & Use Page'}
              </button>
              <button
                className="btn btn-primary"
                disabled={rendering}
                onClick={() => handleConfirm(false)}
              >
                <Check size={18} /> {rendering ? 'Rendering...' : 'Use Full Page'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
