import { useMemo, useRef, useState } from 'react';
import {
  Edit2,
  Eye,
  FileUp,
  Map as MapIcon,
  MoreVertical,
  Plus,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import type { OverlayWithBlob } from '../types';
import { formatBytes } from '../utils/imageEngine';

interface OverlaysScreenProps {
  overlays: OverlayWithBlob[];
  onToggleVisible: (overlay: OverlayWithBlob) => void;
  onEdit: (overlay: OverlayWithBlob) => void;
  onShowOnMap: (overlay: OverlayWithBlob) => void;
  onShare: (overlay: OverlayWithBlob) => void;
  onDelete: (overlay: OverlayWithBlob) => void;
  onCreateNew: () => void;
  onImportKmz: (file: File) => Promise<void>;
}

export function OverlaysScreen({
  overlays,
  onToggleVisible,
  onEdit,
  onShowOnMap,
  onShare,
  onDelete,
  onCreateNew,
  onImportKmz,
}: OverlaysScreenProps) {
  const [fabMenuOpen, setFabMenuOpen] = useState(false);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const kmzInputRef = useRef<HTMLInputElement>(null);

  const filteredOverlays = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return overlays;
    return overlays.filter(
      (ov) =>
        ov.name.toLowerCase().includes(q) ||
        ov.imageName.toLowerCase().includes(q)
    );
  }, [overlays, searchQuery]);

  const handleKmzFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImporting(true);
    try {
      await onImportKmz(file);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="screen-body">
      <div className="container" style={{ paddingBottom: 88 }}>
        {importing && (
          <div className="card" style={{ background: '#fff8e1' }}>
            Importing KMZ overlay...
          </div>
        )}

        {/* Search Overlays */}
        {overlays.length > 0 && (
          <div
            style={{
              position: 'relative',
              marginBottom: 12,
              display: 'flex',
              alignItems: 'center',
            }}
          >
            <Search
              size={18}
              style={{
                position: 'absolute',
                left: 12,
                color: 'var(--text-muted)',
                pointerEvents: 'none',
              }}
            />
            <input
              className="input"
              placeholder="Search overlays..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ paddingLeft: 38, paddingRight: searchQuery ? 38 : 12, background: '#fff' }}
            />
            {searchQuery && (
              <button
                className="icon-btn"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                style={{
                  position: 'absolute',
                  right: 4,
                  width: 32,
                  height: 32,
                  color: 'var(--text-muted)',
                }}
              >
                <X size={16} />
              </button>
            )}
          </div>
        )}

        {overlays.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 28 }}>
            <div style={{ fontWeight: 600, fontSize: 16 }}>No Overlays Yet</div>
            <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
              Tap the + button to create a new overlay from an image or PDF, or import a .kmz file.
            </p>
          </div>
        ) : filteredOverlays.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 24 }}>
            <div style={{ fontWeight: 600 }}>No matching overlays</div>
            <p style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 0 }}>
              No overlays match &ldquo;{searchQuery}&rdquo;.
            </p>
          </div>
        ) : (
          filteredOverlays.map((ov) => (
            <div
              key={ov.id}
              className="card"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                position: 'relative',
              }}
            >
              <input
                type="checkbox"
                checked={ov.visible}
                onChange={() => onToggleVisible(ov)}
                style={{ width: 20, height: 20, accentColor: 'var(--primary)' }}
                aria-label={`Toggle ${ov.name}`}
              />
              <div
                style={{ flex: 1, cursor: 'pointer', minWidth: 0 }}
                onClick={() => onEdit(ov)}
              >
                <div
                  style={{
                    fontWeight: 600,
                    fontSize: 15,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {ov.name}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  {ov.imageWidth} × {ov.imageHeight} px • {formatBytes(ov.imageSizeBytes)}
                </div>
              </div>
              <button
                className="icon-btn"
                onClick={() =>
                  setActiveMenuId(activeMenuId === ov.id ? null : ov.id)
                }
                aria-label="Overlay options"
              >
                <MoreVertical size={20} />
              </button>

              {activeMenuId === ov.id && (
                <div
                  className="modal-backdrop"
                  onClick={() => setActiveMenuId(null)}
                >
                  <div
                    className="modal-card"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <h3 style={{ marginTop: 0 }}>{ov.name}</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <button
                        className="btn btn-outline"
                        onClick={() => {
                          setActiveMenuId(null);
                          onEdit(ov);
                        }}
                      >
                        <Edit2 size={16} /> Edit Overlay
                      </button>
                      <button
                        className="btn btn-outline"
                        onClick={() => {
                          setActiveMenuId(null);
                          onShowOnMap(ov);
                        }}
                      >
                        <MapIcon size={16} /> Show on Map
                      </button>
                      <button
                        className="btn btn-outline"
                        onClick={() => {
                          setActiveMenuId(null);
                          onShare(ov);
                        }}
                      >
                        <Share2 size={16} /> Share KMZ
                      </button>
                      <button
                        className="btn btn-danger"
                        onClick={() => {
                          setActiveMenuId(null);
                          onDelete(ov);
                        }}
                      >
                        <Trash2 size={16} /> Delete
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <input
        ref={kmzInputRef}
        type="file"
        accept=".kmz,.zip"
        style={{ display: 'none' }}
        onChange={handleKmzFile}
      />

      {fabMenuOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setFabMenuOpen(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Add Overlay</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                className="btn btn-primary"
                onClick={() => {
                  setFabMenuOpen(false);
                  onCreateNew();
                }}
              >
                <Eye size={18} /> Create New Overlay (Image / PDF)
              </button>
              <button
                className="btn btn-outline"
                onClick={() => {
                  setFabMenuOpen(false);
                  kmzInputRef.current?.click();
                }}
              >
                <FileUp size={18} /> Import Existing KMZ File
              </button>
            </div>
          </div>
        </div>
      )}

      <button
        className="fab"
        onClick={() => setFabMenuOpen(true)}
        aria-label="Add Overlay"
      >
        <Plus size={26} />
      </button>
    </div>
  );
}
