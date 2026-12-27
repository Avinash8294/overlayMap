import { useRef, useState } from 'react';
import L from 'leaflet';
import {
  CloudDownload,
  Crop,
  Eye,
  Image as ImageIcon,
  Info,
  Map as MapIcon,
  MapPin,
  Share2,
  Trash2,
} from 'lucide-react';
import type { ImageSizeLimit, MapType, OverlayWithBlob } from '../types';
import { formatImagePoint } from '../utils/geoMath';
import { formatBytes, processImageWithLimit } from '../utils/imageEngine';
import {
  downloadTilesForOffline,
  enumerateTilesInBounds,
  saveOfflineAreaRecord,
} from '../utils/tileCache';

interface EditOverlayScreenProps {
  overlay: OverlayWithBlob;
  importSizeLimit: ImageSizeLimit;
  onUpdate: (next: OverlayWithBlob) => void;
  onCropImage: () => void;
  onPickImagePoint: (slot: 'A' | 'B') => void;
  onPickMapPoint: (slot: 'A' | 'B') => void;
  onPreview: () => void;
  onShowOnMap: () => void;
  onShare: () => void;
  onDelete: () => void;
}

const LAYER_CONFIG: Record<MapType, { url: string; layerId: string; label: string }> = {
  satellite: {
    url: 'https://mt{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
    layerId: 'google_satellite',
    label: 'Google Satellite',
  },
  hybrid: {
    url: 'https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
    layerId: 'google_hybrid',
    label: 'Google Hybrid',
  },
  road: {
    url: 'https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
    layerId: 'google_road',
    label: 'Google Road',
  },
  terrain: {
    url: 'https://mt{s}.google.com/vt/lyrs=p&x={x}&y={y}&z={z}',
    layerId: 'google_terrain',
    label: 'Google Terrain',
  },
};

export function EditOverlayScreen({
  overlay,
  importSizeLimit,
  onUpdate,
  onCropImage,
  onPickImagePoint,
  onPickMapPoint,
  onPreview,
  onShowOnMap,
  onShare,
  onDelete,
}: EditOverlayScreenProps) {
  const [showDetails, setShowDetails] = useState(false);
  const [editingName, setEditingName] = useState(overlay.name);
  const [offlineLayer, setOfflineLayer] = useState<MapType>('satellite');
  const [maxZoom, setMaxZoom] = useState(18);
  const [downloading, setDownloading] = useState(false);
  const [dlProgress, setDlProgress] = useState<{ done: number; total: number } | null>(null);
  const [dlStatus, setDlStatus] = useState('');
  const cancelRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleReplaceImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const processed = await processImageWithLimit(file, importSizeLimit);
    onUpdate({
      ...overlay,
      imageName: file.name,
      imageMime: processed.blob.type || file.type || 'image/png',
      imageWidth: processed.width,
      imageHeight: processed.height,
      imageSizeBytes: processed.blob.size,
      imageBlob: processed.blob,
      updatedAt: Date.now(),
    });
  };

  const handleDownloadOfflineTiles = async () => {
    const b = overlay.latLonBox;
    // Strictly download only the area covered by the overlay file (no extra padding)
    const bounds = L.latLngBounds([b.south, b.west], [b.north, b.east]);
    const cfg = LAYER_CONFIG[offlineLayer];
    const minZoom = Math.max(12, maxZoom - 3);
    const tiles = enumerateTilesInBounds(bounds, minZoom, maxZoom, 1200);

    cancelRef.current = false;
    setDownloading(true);
    setDlStatus('');
    setDlProgress({ done: 0, total: tiles.length });
    try {
      const res = await downloadTilesForOffline(
        cfg.url,
        cfg.layerId,
        tiles,
        (done, total) => setDlProgress({ done, total }),
        () => cancelRef.current
      );
      await saveOfflineAreaRecord({
        id: `ovarea_${overlay.id}_${offlineLayer}`,
        name: overlay.name,
        layerId: cfg.layerId,
        urlTemplate: cfg.url,
        bounds: {
          north: b.north,
          south: b.south,
          east: b.east,
          west: b.west,
        },
        minZoom,
        maxZoom,
        tileCount: res.downloaded + res.skipped,
        savedAt: Date.now(),
      });
      setDlStatus(
        cancelRef.current
          ? `Cancelled (${res.downloaded} new, ${res.skipped} cached)`
          : `Saved ${res.downloaded} new tile(s) (${res.skipped} already cached) for "${overlay.name}"`
      );
    } catch (err: any) {
      setDlStatus(`Download failed: ${err?.message || err}`);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="screen-body">
      <div className="container">
        <div className="card">
          <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
            Overlay Name
          </label>
          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <input
              className="input"
              value={editingName}
              onChange={(e) => setEditingName(e.target.value)}
            />
            <button
              className="btn btn-primary"
              onClick={() =>
                onUpdate({
                  ...overlay,
                  name: editingName.trim() || overlay.name,
                  updatedAt: Date.now(),
                })
              }
            >
              Save
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: 14,
            }}
          >
            <span style={{ fontWeight: 600 }}>Visible on Map</span>
            <input
              type="checkbox"
              checked={overlay.visible}
              onChange={(e) =>
                onUpdate({ ...overlay, visible: e.target.checked, updatedAt: Date.now() })
              }
              style={{ width: 20, height: 20, accentColor: 'var(--primary)' }}
            />
          </div>
        </div>

        <div className="card">
          <div style={{ fontWeight: 600, marginBottom: 8 }}>Pin Points (Tie Points)</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button className="btn btn-outline" onClick={() => onPickImagePoint('A')}>
              <ImageIcon size={16} /> Image A
            </button>
            <button className="btn btn-outline" onClick={() => onPickMapPoint('A')}>
              <MapPin size={16} /> Map A
            </button>
            <button className="btn btn-outline" onClick={() => onPickImagePoint('B')}>
              <ImageIcon size={16} /> Image B
            </button>
            <button className="btn btn-outline" onClick={() => onPickMapPoint('B')}>
              <MapPin size={16} /> Map B
            </button>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 10 }}>
            <div>
              A: {formatImagePoint(overlay.tiePoints[0].image)} →{' '}
              {overlay.tiePoints[0].geo.lat.toFixed(5)}, {overlay.tiePoints[0].geo.lng.toFixed(5)}
            </div>
            <div>
              B: {formatImagePoint(overlay.tiePoints[1].image)} →{' '}
              {overlay.tiePoints[1].geo.lat.toFixed(5)}, {overlay.tiePoints[1].geo.lng.toFixed(5)}
            </div>
          </div>
        </div>

        {/* Download Offline Tiles Related to This Overlay/File */}
        <div className="card">
          <div style={{ fontWeight: 600, marginBottom: 4 }}>
            Offline Map Tiles for This File
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>
            Download map tiles covering this overlay&apos;s exact area for offline viewing.
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
            <select
              className="input"
              value={offlineLayer}
              disabled={downloading}
              onChange={(e) => setOfflineLayer(e.target.value as MapType)}
            >
              {(['satellite', 'hybrid', 'road', 'terrain'] as MapType[]).map((t) => (
                <option key={t} value={t}>
                  {LAYER_CONFIG[t].label}
                </option>
              ))}
            </select>
            <select
              className="input"
              value={maxZoom}
              disabled={downloading}
              onChange={(e) => setMaxZoom(parseInt(e.target.value, 10))}
            >
              <option value={16}>Up to Zoom 16</option>
              <option value={17}>Up to Zoom 17</option>
              <option value={18}>Up to Zoom 18 (Recommended)</option>
              <option value={19}>Up to Zoom 19 (Detailed)</option>
              <option value={20}>Up to Zoom 20 (Max)</option>
            </select>
          </div>
          {downloading && dlProgress && (
            <div style={{ marginBottom: 8 }}>
              <div style={{ fontSize: 12, marginBottom: 4 }}>
                Downloading: {dlProgress.done} / {dlProgress.total} tiles
              </div>
              <div
                style={{
                  width: '100%',
                  height: 8,
                  background: '#e0e0e0',
                  borderRadius: 999,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.round(
                      (dlProgress.done / Math.max(1, dlProgress.total)) * 100
                    )}%`,
                    height: '100%',
                    background: 'var(--primary)',
                  }}
                />
              </div>
            </div>
          )}
          {dlStatus && (
            <div style={{ fontSize: 12, color: 'var(--primary)', marginBottom: 8 }}>
              {dlStatus}
            </div>
          )}
          {!downloading ? (
            <button
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={handleDownloadOfflineTiles}
            >
              <CloudDownload size={16} /> Download Offline Tiles
            </button>
          ) : (
            <button
              className="btn btn-danger"
              style={{ width: '100%' }}
              onClick={() => {
                cancelRef.current = true;
              }}
            >
              Cancel Download
            </button>
          )}
        </div>

        <div className="card">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <button className="btn btn-primary" onClick={onPreview}>
              <Eye size={16} /> Preview
            </button>
            <button className="btn btn-primary" onClick={onShowOnMap}>
              <MapIcon size={16} /> Map
            </button>
            <button className="btn btn-outline" onClick={onShare}>
              <Share2 size={16} /> Share KMZ
            </button>
            <button
              className="btn btn-outline"
              onClick={() => setShowDetails((s) => !s)}
            >
              <Info size={16} /> {showDetails ? 'Hide Details' : 'Show Details'}
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleReplaceImage}
          />
          <div style={{ display: 'flex', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
            <button
              className="btn btn-outline"
              style={{ flex: 1 }}
              onClick={() => fileInputRef.current?.click()}
            >
              Replace Image
            </button>
            <button className="btn btn-outline" onClick={onCropImage}>
              <Crop size={16} /> Crop
            </button>
            <button className="btn btn-danger" onClick={onDelete}>
              <Trash2 size={16} /> Delete
            </button>
          </div>
        </div>

        {showDetails && (
          <div className="card" style={{ fontSize: 12 }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>Overlay Details</div>
            <div>File: {overlay.imageName}</div>
            <div>
              Resolution: {overlay.imageWidth} × {overlay.imageHeight} px
            </div>
            <div>Size: {formatBytes(overlay.imageSizeBytes)}</div>
            <div>North: {overlay.latLonBox.north.toFixed(6)}</div>
            <div>South: {overlay.latLonBox.south.toFixed(6)}</div>
            <div>East: {overlay.latLonBox.east.toFixed(6)}</div>
            <div>West: {overlay.latLonBox.west.toFixed(6)}</div>
            <div>Rotation: {overlay.latLonBox.rotation.toFixed(4)}°</div>
          </div>
        )}
      </div>
    </div>
  );
}
