import { useEffect, useRef, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';

interface CropImageScreenProps {
  imageBlob: Blob;
  imageWidth: number;
  imageHeight: number;
  onConfirm: (croppedBlob: Blob, width: number, height: number) => void;
  onCancel: () => void;
}

interface CropRect {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  w: number; // 0..1 normalized
  h: number; // 0..1 normalized
}

type DragHandle = 'move' | 'tl' | 'tr' | 'bl' | 'br' | null;

export function CropImageScreen({
  imageBlob,
  imageWidth,
  imageHeight,
  onConfirm,
  onCancel,
}: CropImageScreenProps) {
  const [imgUrl, setImgUrl] = useState('');
  const [crop, setCrop] = useState<CropRect>({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  const [cropping, setCropping] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    handle: DragHandle;
    startX: number;
    startY: number;
    orig: CropRect;
    stageW: number;
    stageH: number;
  } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(imageBlob);
    setImgUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageBlob]);

  const startDrag = (handle: DragHandle, e: React.PointerEvent) => {
    e.stopPropagation();
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    dragRef.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...crop },
      stageW: Math.max(1, rect.width),
      stageH: Math.max(1, rect.height),
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || !d.handle) return;
    const dx = (e.clientX - d.startX) / d.stageW;
    const dy = (e.clientY - d.startY) / d.stageH;
    const minSize = 0.05;
    let { x, y, w, h } = d.orig;

    if (d.handle === 'move') {
      x = Math.max(0, Math.min(1 - w, x + dx));
      y = Math.max(0, Math.min(1 - h, y + dy));
    } else if (d.handle === 'tl') {
      const nx = Math.max(0, Math.min(x + w - minSize, x + dx));
      const ny = Math.max(0, Math.min(y + h - minSize, y + dy));
      w = w + (x - nx);
      h = h + (y - ny);
      x = nx;
      y = ny;
    } else if (d.handle === 'tr') {
      const nw = Math.max(minSize, Math.min(1 - x, w + dx));
      const ny = Math.max(0, Math.min(y + h - minSize, y + dy));
      h = h + (y - ny);
      y = ny;
      w = nw;
    } else if (d.handle === 'bl') {
      const nx = Math.max(0, Math.min(x + w - minSize, x + dx));
      const nh = Math.max(minSize, Math.min(1 - y, h + dy));
      w = w + (x - nx);
      x = nx;
      h = nh;
    } else if (d.handle === 'br') {
      w = Math.max(minSize, Math.min(1 - x, w + dx));
      h = Math.max(minSize, Math.min(1 - y, h + dy));
    }

    setCrop({ x, y, w, h });
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const handleApplyCrop = async () => {
    setCropping(true);
    try {
      const sx = Math.round(crop.x * imageWidth);
      const sy = Math.round(crop.y * imageHeight);
      const sw = Math.max(1, Math.round(crop.w * imageWidth));
      const sh = Math.max(1, Math.round(crop.h * imageHeight));

      const bmp = await createImageBitmap(imageBlob);
      const canvas = document.createElement('canvas');
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bmp.close();
        throw new Error('Canvas 2D unavailable');
      }
      ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, sw, sh);
      bmp.close();

      const outMime = imageBlob.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
      const outBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode cropped image'))),
          outMime,
          0.95
        );
      });
      onConfirm(outBlob, sw, sh);
    } catch (err: any) {
      alert(`Crop failed: ${err?.message || err}`);
    } finally {
      setCropping(false);
    }
  };

  const outW = Math.max(1, Math.round(crop.w * imageWidth));
  const outH = Math.max(1, Math.round(crop.h * imageHeight));

  const handleStyle: React.CSSProperties = {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: '50%',
    background: '#ffeb3b',
    border: '3px solid #1b5e20',
    boxShadow: '0 2px 6px rgba(0,0,0,0.45)',
    touchAction: 'none',
    transform: 'translate(-50%, -50%)',
  };

  return (
    <div
      className="screen-body-full"
      style={{
        background: '#111',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          color: '#fff',
          fontSize: 13,
          marginBottom: 10,
          textAlign: 'center',
        }}
      >
        Drag corners to crop • Output: <strong>{outW} × {outH} px</strong>
      </div>

      <div
        ref={stageRef}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        style={{
          position: 'relative',
          maxWidth: '100%',
          maxHeight: 'calc(100% - 110px)',
          touchAction: 'none',
          userSelect: 'none',
        }}
      >
        {imgUrl && (
          <img
            src={imgUrl}
            alt="Crop preview"
            draggable={false}
            style={{
              display: 'block',
              maxWidth: '100%',
              maxHeight: '65vh',
              objectFit: 'contain',
              pointerEvents: 'none',
            }}
          />
        )}

        {/* Active Crop Box */}
        <div
          onPointerDown={(e) => startDrag('move', e)}
          style={{
            position: 'absolute',
            left: `${crop.x * 100}%`,
            top: `${crop.y * 100}%`,
            width: `${crop.w * 100}%`,
            height: `${crop.h * 100}%`,
            border: '2px solid #ffeb3b',
            boxShadow: '0 0 0 9999px rgba(0,0,0,0.52)',
            cursor: 'move',
            touchAction: 'none',
          }}
        />

        {/* Corner Drag Handles */}
        <div
          onPointerDown={(e) => startDrag('tl', e)}
          style={{
            ...handleStyle,
            left: `${crop.x * 100}%`,
            top: `${crop.y * 100}%`,
          }}
        />
        <div
          onPointerDown={(e) => startDrag('tr', e)}
          style={{
            ...handleStyle,
            left: `${(crop.x + crop.w) * 100}%`,
            top: `${crop.y * 100}%`,
          }}
        />
        <div
          onPointerDown={(e) => startDrag('bl', e)}
          style={{
            ...handleStyle,
            left: `${crop.x * 100}%`,
            top: `${(crop.y + crop.h) * 100}%`,
          }}
        />
        <div
          onPointerDown={(e) => startDrag('br', e)}
          style={{
            ...handleStyle,
            left: `${(crop.x + crop.w) * 100}%`,
            top: `${(crop.y + crop.h) * 100}%`,
          }}
        />
      </div>

      <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
        <button
          className="btn btn-outline"
          disabled={cropping}
          onClick={() => setCrop({ x: 0, y: 0, w: 1, h: 1 })}
        >
          <RotateCcw size={16} /> Full
        </button>
        <button className="btn btn-outline" disabled={cropping} onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={cropping} onClick={handleApplyCrop}>
          <Check size={16} /> {cropping ? 'Cropping...' : 'Apply Crop'}
        </button>
      </div>
    </div>
  );
}
