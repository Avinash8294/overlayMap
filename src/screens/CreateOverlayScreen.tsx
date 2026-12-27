import { useRef, useState } from 'react';
import { Check, Crop, FileText, Image as ImageIcon, MapPin } from 'lucide-react';
import type { ImageSizeLimit, OverlayWizardDraft } from '../types';
import { formatImagePoint } from '../utils/geoMath';
import { formatBytes, processImageWithLimit } from '../utils/imageEngine';

interface CreateOverlayScreenProps {
  draft: OverlayWizardDraft;
  importSizeLimit: ImageSizeLimit;
  onUpdateDraft: (next: OverlayWizardDraft) => void;
  onOpenPdfPicker: (file: File) => void;
  onCropImage: () => void;
  onPickImagePoint: (slot: 'A' | 'B') => void;
  onPickMapPoint: (slot: 'A' | 'B') => void;
  onSaveOverlay: () => void;
}

export function CreateOverlayScreen({
  draft,
  importSizeLimit,
  onUpdateDraft,
  onOpenPdfPicker,
  onCropImage,
  onPickImagePoint,
  onPickMapPoint,
  onSaveOverlay,
}: CreateOverlayScreenProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [processing, setProcessing] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      onOpenPdfPicker(file);
      return;
    }

    setProcessing(true);
    try {
      const processed = await processImageWithLimit(file, importSizeLimit);
      const baseName = file.name.replace(/\.[^.]+$/, '');
      onUpdateDraft({
        ...draft,
        name: draft.name || baseName,
        imageName: file.name,
        imageMime: processed.blob.type || file.type || 'image/png',
        imageWidth: processed.width,
        imageHeight: processed.height,
        imageBlob: processed.blob,
        tiePointA: { image: null, geo: null },
        tiePointB: { image: null, geo: null },
        step: 2,
      });
    } catch (err: any) {
      alert(err?.message || 'Failed to load image');
    } finally {
      setProcessing(false);
    }
  };

  const readyToSave =
    Boolean(draft.imageBlob) &&
    Boolean(draft.tiePointA.image) &&
    Boolean(draft.tiePointA.geo) &&
    Boolean(draft.tiePointB.image) &&
    Boolean(draft.tiePointB.geo) &&
    draft.name.trim().length > 0;

  return (
    <div className="screen-body">
      <div className="container">
        <div className="card">
          <div style={{ fontWeight: 700, fontSize: 16 }}>Create Overlay Wizard</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
            Pin your image or PDF to the live map using two alignment tie points (A and B).
          </div>
        </div>

        {/* Step 1: Select Image or PDF */}
        <div className="card">
          <div style={{ fontWeight: 600, marginBottom: 8 }}>
            1. Select Overlay Image or PDF
          </div>
          {draft.imageBlob ? (
            <div style={{ fontSize: 13, marginBottom: 10 }}>
              <strong>{draft.imageName}</strong> ({draft.imageWidth} × {draft.imageHeight} px,{' '}
              {formatBytes(draft.imageBlob.size)})
            </div>
          ) : (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>
              Supports PNG, JPG, WEBP, GIF, BMP, SVG, and PDF — no image size restrictions.
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.pdf,application/pdf"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              className="btn btn-primary"
              disabled={processing}
              onClick={() => fileInputRef.current?.click()}
            >
              {processing ? (
                'Loading...'
              ) : (
                <>
                  <ImageIcon size={18} /> <FileText size={18} />{' '}
                  {draft.imageBlob ? 'Change Image / PDF' : 'Choose Image or PDF'}
                </>
              )}
            </button>
            {draft.imageBlob && (
              <button className="btn btn-outline" onClick={onCropImage}>
                <Crop size={18} /> Crop Image
              </button>
            )}
          </div>
        </div>

        {/* Step 2 & 3: Point A */}
        <div className="card" style={{ opacity: draft.imageBlob ? 1 : 0.5 }}>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>2. Alignment Point A</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              className="btn btn-outline"
              disabled={!draft.imageBlob}
              onClick={() => onPickImagePoint('A')}
            >
              <ImageIcon size={16} /> Pick Image Point A:{' '}
              {formatImagePoint(draft.tiePointA.image)}
            </button>
            <button
              className="btn btn-outline"
              disabled={!draft.imageBlob}
              onClick={() => onPickMapPoint('A')}
            >
              <MapPin size={16} /> Pick Map Point A:{' '}
              {draft.tiePointA.geo
                ? `${draft.tiePointA.geo.lat.toFixed(5)}, ${draft.tiePointA.geo.lng.toFixed(5)}`
                : 'Not set'}
            </button>
          </div>
        </div>

        {/* Step 4 & 5: Point B */}
        <div className="card" style={{ opacity: draft.imageBlob ? 1 : 0.5 }}>
          <div style={{ fontWeight: 600, marginBottom: 8 }}>3. Alignment Point B</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              className="btn btn-outline"
              disabled={!draft.imageBlob}
              onClick={() => onPickImagePoint('B')}
            >
              <ImageIcon size={16} /> Pick Image Point B:{' '}
              {formatImagePoint(draft.tiePointB.image)}
            </button>
            <button
              className="btn btn-outline"
              disabled={!draft.imageBlob}
              onClick={() => onPickMapPoint('B')}
            >
              <MapPin size={16} /> Pick Map Point B:{' '}
              {draft.tiePointB.geo
                ? `${draft.tiePointB.geo.lat.toFixed(5)}, ${draft.tiePointB.geo.lng.toFixed(5)}`
                : 'Not set'}
            </button>
          </div>
        </div>

        {/* Step 6: Name & Save */}
        <div className="card">
          <div style={{ fontWeight: 600, marginBottom: 8 }}>4. Name Overlay</div>
          <input
            className="input"
            placeholder="Overlay name"
            value={draft.name}
            onChange={(e) => onUpdateDraft({ ...draft, name: e.target.value })}
          />
          <button
            className="btn btn-primary"
            style={{ width: '100%', marginTop: 12 }}
            disabled={!readyToSave}
            onClick={onSaveOverlay}
          >
            <Check size={18} /> Save &amp; Open Edit Overlay
          </button>
        </div>
      </div>
    </div>
  );
}
