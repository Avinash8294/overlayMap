import { useEffect, useRef, useState } from 'react';
import { Check, ZoomIn, ZoomOut } from 'lucide-react';
import type { ImagePoint } from '../types';

interface PointImageScreenProps {
  imageBlob: Blob;
  imageWidth: number;
  imageHeight: number;
  slot: 'A' | 'B';
  initialPoint: ImagePoint | null;
  otherPoint: ImagePoint | null;
  onConfirm: (pt: ImagePoint) => void;
  onCancel: () => void;
}

/**
 * Silky-smooth 60fps zoomable/pannable large-image tie-point picker.
 * Updates DOM transforms directly via refs + rAF during drag/pinch to avoid React re-render lag.
 */
export function PointImageScreen({
  imageBlob,
  imageWidth,
  imageHeight,
  slot,
  initialPoint,
  otherPoint,
  onConfirm,
  onCancel,
}: PointImageScreenProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const otherPinRef = useRef<HTMLDivElement>(null);
  const coordsTextRef = useRef<HTMLSpanElement>(null);

  const [imgUrl, setImgUrl] = useState<string>('');

  const scaleRef = useRef(1);
  const offsetRef = useRef({ x: 0, y: 0 });
  const rafRef = useRef(0);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{
    dist: number;
    midX: number;
    midY: number;
    scale: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const lastTapRef = useRef<number>(0);

  const getCrosshairImageCoords = (): ImagePoint => {
    const el = containerRef.current;
    if (!el) return { x: imageWidth / 2, y: imageHeight / 2 };
    const rect = el.getBoundingClientRect();
    const cx = (rect.width / 2 - offsetRef.current.x) / scaleRef.current;
    const cy = (rect.height / 2 - offsetRef.current.y) / scaleRef.current;
    return {
      x: Math.max(0, Math.min(imageWidth, cx)),
      y: Math.max(0, Math.min(imageHeight, cy)),
    };
  };

  const paintTransform = () => {
    rafRef.current = 0;
    const s = scaleRef.current;
    const o = offsetRef.current;

    if (imgRef.current) {
      imgRef.current.style.transform = `translate3d(${o.x}px, ${o.y}px, 0) scale(${s})`;
    }
    if (otherPinRef.current && otherPoint) {
      otherPinRef.current.style.transform = `translate3d(${o.x + otherPoint.x * s}px, ${
        o.y + otherPoint.y * s
      }px, 0) translate(-50%, -50%)`;
    }
    if (coordsTextRef.current) {
      const pt = getCrosshairImageCoords();
      coordsTextRef.current.textContent = `(${Math.round(pt.x)}, ${Math.round(pt.y)} px)`;
    }
  };

  const applyTransform = (nextScale: number, nextOffset: { x: number; y: number }) => {
    scaleRef.current = Math.max(0.05, Math.min(25, nextScale));
    offsetRef.current = nextOffset;
    if (!rafRef.current) {
      rafRef.current = requestAnimationFrame(paintTransform);
    }
  };

  useEffect(() => {
    const url = URL.createObjectURL(imageBlob);
    setImgUrl(url);
    return () => {
      URL.revokeObjectURL(url);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [imageBlob]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !imageWidth || !imageHeight) return;
    const rect = el.getBoundingClientRect();
    const fitScale = Math.min(rect.width / imageWidth, rect.height / imageHeight) * 0.9;
    const startScale = initialPoint ? Math.max(fitScale, 1) : fitScale;
    const target = initialPoint || { x: imageWidth / 2, y: imageHeight / 2 };
    scaleRef.current = startScale;
    offsetRef.current = {
      x: rect.width / 2 - target.x * startScale,
      y: rect.height / 2 - target.y * startScale,
    };
    paintTransform();
  }, [imageWidth, imageHeight, initialPoint, imgUrl]);

  const zoomAtPoint = (factor: number, clientX?: number, clientY?: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = clientX !== undefined ? clientX - rect.left : rect.width / 2;
    const py = clientY !== undefined ? clientY - rect.top : rect.height / 2;
    const curScale = scaleRef.current;
    const curOffset = offsetRef.current;
    const nextScale = Math.max(0.05, Math.min(25, curScale * factor));
    const ratio = nextScale / curScale;
    applyTransform(nextScale, {
      x: px - (px - curOffset.x) * ratio,
      y: py - (py - curOffset.y) * ratio,
    });
  };

  const startPinchIfTwoPointers = () => {
    const pts = Array.from(pointersRef.current.values());
    if (pts.length === 2) {
      const [p1, p2] = pts;
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const rect = containerRef.current?.getBoundingClientRect();
      const midX = (p1.x + p2.x) / 2 - (rect?.left ?? 0);
      const midY = (p1.y + p2.y) / 2 - (rect?.top ?? 0);
      pinchStartRef.current = {
        dist: Math.max(1, dist),
        midX,
        midY,
        scale: scaleRef.current,
        offsetX: offsetRef.current.x,
        offsetY: offsetRef.current.y,
      };
    } else {
      pinchStartRef.current = null;
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        zoomAtPoint(scaleRef.current < 1.5 ? 2.5 : 0.4, e.clientX, e.clientY);
        lastTapRef.current = 0;
        return;
      }
      lastTapRef.current = now;
    } else if (pointersRef.current.size === 2) {
      lastTapRef.current = 0;
      startPinchIfTwoPointers();
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const prev = pointersRef.current.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 1) {
      applyTransform(scaleRef.current, {
        x: offsetRef.current.x + dx,
        y: offsetRef.current.y + dy,
      });
    } else if (pointersRef.current.size >= 2 && pinchStartRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const [p1, p2] = pts;
      const dist = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const rect = containerRef.current?.getBoundingClientRect();
      const midX = (p1.x + p2.x) / 2 - (rect?.left ?? 0);
      const midY = (p1.y + p2.y) / 2 - (rect?.top ?? 0);

      const ps = pinchStartRef.current;
      const nextScale = Math.max(0.05, Math.min(25, ps.scale * (dist / ps.dist)));
      const ratio = nextScale / ps.scale;
      applyTransform(nextScale, {
        x: midX - (ps.midX - ps.offsetX) * ratio,
        y: midY - (ps.midY - ps.offsetY) * ratio,
      });
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    zoomAtPoint(e.deltaY < 0 ? 1.18 : 0.85, e.clientX, e.clientY);
  };

  return (
    <div className="screen-body-full" style={{ background: '#111' }}>
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onWheel={handleWheel}
        style={{
          width: '100%',
          height: '100%',
          position: 'relative',
          overflow: 'hidden',
          touchAction: 'none',
          cursor: 'grab',
        }}
      >
        {imgUrl && (
          <img
            ref={imgRef}
            src={imgUrl}
            alt="Pick tie point"
            draggable={false}
            decoding="async"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: imageWidth,
              height: imageHeight,
              maxWidth: 'none',
              maxHeight: 'none',
              transformOrigin: '0 0',
              willChange: 'transform',
              backfaceVisibility: 'hidden',
              userSelect: 'none',
            }}
          />
        )}

        {otherPoint && (
          <div
            ref={otherPinRef}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: 18,
              height: 18,
              borderRadius: '50%',
              background: slot === 'A' ? '#1976d2' : '#d32f2f',
              border: '2px solid #fff',
              color: '#fff',
              fontSize: 10,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
              willChange: 'transform',
            }}
          >
            {slot === 'A' ? 'B' : 'A'}
          </div>
        )}

        {/* Precision Crosshair */}
        <div className="crosshair-overlay">
          <svg width="56" height="56" viewBox="0 0 56 56">
            <circle cx="28" cy="28" r="18" fill="none" stroke="#ffeb3b" strokeWidth="2" />
            <line x1="28" y1="2" x2="28" y2="20" stroke="#ffeb3b" strokeWidth="2" />
            <line x1="28" y1="36" x2="28" y2="54" stroke="#ffeb3b" strokeWidth="2" />
            <line x1="2" y1="28" x2="20" y2="28" stroke="#ffeb3b" strokeWidth="2" />
            <line x1="36" y1="28" x2="54" y2="28" stroke="#ffeb3b" strokeWidth="2" />
            <circle cx="28" cy="28" r="2.5" fill="#f44336" />
          </svg>
        </div>
      </div>

      {/* Top instruction banner */}
      <div
        style={{
          position: 'absolute',
          top: 10,
          left: 10,
          right: 10,
          background: 'rgba(0,0,0,0.72)',
          color: '#fff',
          padding: '8px 12px',
          borderRadius: 8,
          fontSize: 13,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          pointerEvents: 'none',
        }}
      >
        <span>
          Pinch/drag image for <strong>Image Point {slot}</strong>{' '}
          <span ref={coordsTextRef} />
        </span>
      </div>

      {/* Zoom + Confirm controls */}
      <div
        style={{
          position: 'absolute',
          bottom: 16,
          left: 16,
          right: 16,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className="btn btn-outline"
            onClick={() => zoomAtPoint(1.4)}
            aria-label="Zoom in"
          >
            <ZoomIn size={18} />
          </button>
          <button
            className="btn btn-outline"
            onClick={() => zoomAtPoint(0.7)}
            aria-label="Zoom out"
          >
            <ZoomOut size={18} />
          </button>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-outline" onClick={onCancel}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            onClick={() => onConfirm(getCrosshairImageCoords())}
          >
            <Check size={18} /> Set Point {slot}
          </button>
        </div>
      </div>
    </div>
  );
}
