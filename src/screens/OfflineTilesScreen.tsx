import { useCallback, useEffect, useState } from 'react';
import {
  FileDown,
  HardDrive,
  Map as MapIcon,
  Package,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { AppSettings, OverlayWithBlob } from '../types';
import { formatBytes } from '../utils/imageEngine';
import { exportBoundsToKmz, exportBoundsToPdf } from '../utils/mapPdfExport';
import { shareOrDownloadBlob } from '../utils/share';
import {
  type LayerCacheStat,
  type OfflineAreaRecord,
  clearLayerTiles,
  clearTileCache,
  deleteOfflineAreaRecord,
  getAllOfflineAreas,
  getLayerCacheStats,
  getTileCacheStats,
} from '../utils/tileCache';

interface OfflineTilesScreenProps {
  overlays: OverlayWithBlob[];
  settings: AppSettings;
  onViewAreaOnMap: (area: OfflineAreaRecord) => void;
}

const LAYER_LABELS: Record<string, string> = {
  google_satellite: 'Google Satellite',
  google_hybrid: 'Google Hybrid',
  google_road: 'Google Road',
  google_terrain: 'Google Terrain',
  carto_nopois: 'Road (No POIs)',
};

export function OfflineTilesScreen({
  overlays,
  settings,
  onViewAreaOnMap,
}: OfflineTilesScreenProps) {
  const [totalStats, setTotalStats] = useState<{ count: number; totalBytes: number }>({
    count: 0,
    totalBytes: 0,
  });
  const [layers, setLayers] = useState<LayerCacheStat[]>([]);
  const [areas, setAreas] = useState<OfflineAreaRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [exportArea, setExportArea] = useState<OfflineAreaRecord | null>(null);
  const [exportFormat, setExportFormat] = useState<'pdf' | 'kmz'>('pdf');
  const [dpiScale, setDpiScale] = useState(2);
  const [jpegQuality, setJpegQuality] = useState(0.92);
  const [includeOverlays, setIncludeOverlays] = useState(true);
  const [exporting, setExporting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [tot, layerList, areaList] = await Promise.all([
        getTileCacheStats(),
        getLayerCacheStats(),
        getAllOfflineAreas(),
      ]);
      setTotalStats(tot);
      setLayers(layerList);
      setAreas(areaList);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleRunExport = async () => {
    if (!exportArea) return;
    setExporting(true);
    try {
      const activeOverlays = includeOverlays ? overlays.filter((o) => o.visible) : [];
      const opts = {
        dpiScale,
        jpegQuality,
        opacity: settings.overlayOpacity,
        title: exportArea.name,
        layerId: exportArea.layerId,
        urlTemplate: exportArea.urlTemplate,
      };
      const safe = exportArea.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      if (exportFormat === 'pdf') {
        const blob = await exportBoundsToPdf(
          exportArea.bounds,
          exportArea.maxZoom,
          activeOverlays,
          opts
        );
        await shareOrDownloadBlob(blob, `${safe}.pdf`, exportArea.name);
      } else {
        const blob = await exportBoundsToKmz(
          exportArea.bounds,
          exportArea.maxZoom,
          activeOverlays,
          opts
        );
        await shareOrDownloadBlob(blob, `${safe}.kmz`, exportArea.name);
      }
      setExportArea(null);
    } catch (err: any) {
      alert(`Export failed: ${err?.message || err}`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="screen-body">
      <div className="container">
        {/* Total Storage Overview */}
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <HardDrive size={24} color="var(--primary)" />
              <div>
                <div style={{ fontWeight: 700, fontSize: 16 }}>Tile Cache Storage</div>
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  {loading
                    ? 'Calculating...'
                    : `${totalStats.count.toLocaleString()} tiles • ${formatBytes(
                        totalStats.totalBytes
                      )}`}
                </div>
              </div>
            </div>
            <button className="icon-btn" onClick={loadAll} title="Refresh">
              <RefreshCw size={18} />
            </button>
          </div>

          {layers.length > 0 && (
            <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {layers.map((l) => (
                <div
                  key={l.layerId}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: '#f5f8f5',
                    border: '1px solid var(--border)',
                    fontSize: 13,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600 }}>
                      {LAYER_LABELS[l.layerId] || l.layerId}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {l.count.toLocaleString()} tiles • {formatBytes(l.totalBytes)}
                    </div>
                  </div>
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={async () => {
                      if (
                        confirm(
                          `Clear cached tiles for ${LAYER_LABELS[l.layerId] || l.layerId}?`
                        )
                      ) {
                        await clearLayerTiles(l.layerId);
                        await loadAll();
                      }
                    }}
                  >
                    <Trash2 size={14} /> Clear
                  </button>
                </div>
              ))}
            </div>
          )}

          {totalStats.count > 0 && (
            <button
              className="btn btn-danger btn-sm"
              style={{ marginTop: 12, width: '100%' }}
              onClick={async () => {
                if (confirm('Clear ALL cached offline map tiles?')) {
                  await clearTileCache();
                  await loadAll();
                }
              }}
            >
              <Trash2 size={14} /> Clear All Tile Storage
            </button>
          )}
        </div>

        {/* Saved Offline Tile Areas */}
        <div style={{ fontWeight: 700, fontSize: 15, margin: '8px 4px' }}>
          Downloaded Offline Areas ({areas.length})
        </div>

        {areas.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 24 }}>
            <div style={{ fontWeight: 600 }}>No Downloaded Areas Yet</div>
            <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Use <strong>Download Offline Tiles</strong> inside an Overlay or on the{' '}
              <strong>Map</strong> screen to save an area here for offline viewing &amp; PDF/KMZ
              export.
            </p>
          </div>
        ) : (
          areas.map((area) => (
            <div key={area.id} className="card">
              <div style={{ fontWeight: 700, fontSize: 15 }}>{area.name}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                {LAYER_LABELS[area.layerId] || area.layerId} • Zoom {area.minZoom}–{area.maxZoom} •{' '}
                {area.tileCount} tiles • {new Date(area.savedAt).toLocaleDateString()}
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <button
                  className="btn btn-outline btn-sm"
                  onClick={() => onViewAreaOnMap(area)}
                >
                  <MapIcon size={14} /> View
                </button>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setExportFormat('pdf');
                    setExportArea(area);
                  }}
                >
                  <FileDown size={14} /> Export PDF
                </button>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setExportFormat('kmz');
                    setExportArea(area);
                  }}
                >
                  <Package size={14} /> Export KMZ
                </button>
                <button
                  className="btn btn-danger btn-sm"
                  onClick={async () => {
                    if (confirm(`Remove saved area "${area.name}" from list?`)) {
                      await deleteOfflineAreaRecord(area.id);
                      await loadAll();
                    }
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Export Quality & DPI Modal */}
      {exportArea && (
        <div className="modal-backdrop" onClick={() => !exporting && setExportArea(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>
                Export {exportFormat.toUpperCase()} — {exportArea.name}
              </h3>
              {!exporting && (
                <button className="icon-btn" onClick={() => setExportArea(null)}>
                  <X size={18} />
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
              <div>
                <label style={{ fontSize: 13, fontWeight: 600 }}>Format</label>
                <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                  <button
                    className={`btn btn-sm ${exportFormat === 'pdf' ? 'btn-primary' : 'btn-outline'}`}
                    style={{ flex: 1 }}
                    onClick={() => setExportFormat('pdf')}
                  >
                    PDF Document
                  </button>
                  <button
                    className={`btn btn-sm ${exportFormat === 'kmz' ? 'btn-primary' : 'btn-outline'}`}
                    style={{ flex: 1 }}
                    onClick={() => setExportFormat('kmz')}
                  >
                    KMZ Overlay
                  </button>
                </div>
              </div>

              <div>
                <label style={{ fontSize: 13, fontWeight: 600 }}>DPI / Resolution</label>
                <select
                  className="input"
                  style={{ marginTop: 6 }}
                  value={dpiScale}
                  onChange={(e) => setDpiScale(parseInt(e.target.value, 10))}
                >
                  <option value={1}>1x — Standard (~72 DPI)</option>
                  <option value={2}>2x — High (~150 DPI)</option>
                  <option value={3}>3x — Ultra (~225 DPI)</option>
                  <option value={4}>4x — Print (~300 DPI)</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: 13, fontWeight: 600 }}>
                  Image Quality: {Math.round(jpegQuality * 100)}%
                </label>
                <input
                  type="range"
                  min={0.5}
                  max={1}
                  step={0.05}
                  value={jpegQuality}
                  onChange={(e) => setJpegQuality(parseFloat(e.target.value))}
                  style={{ width: '100%', accentColor: 'var(--primary)', marginTop: 6 }}
                />
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={includeOverlays}
                  onChange={(e) => setIncludeOverlays(e.target.checked)}
                />
                Include visible overlays (at {Math.round(settings.overlayOpacity * 100)}% opacity)
              </label>

              <button
                className="btn btn-primary"
                disabled={exporting}
                onClick={handleRunExport}
              >
                {exporting ? 'Exporting...' : `Export ${exportFormat.toUpperCase()}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
