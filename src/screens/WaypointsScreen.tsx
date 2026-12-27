import { useRef, useState } from 'react';
import { FileUp, MoreVertical, Plus, Share2, Trash2 } from 'lucide-react';
import type { WaypointList } from '../types';

interface WaypointsScreenProps {
  lists: WaypointList[];
  onToggleVisible: (list: WaypointList) => void;
  onOpenList: (list: WaypointList) => void;
  onShareList: (list: WaypointList) => void;
  onDeleteList: (list: WaypointList) => void;
  onImportGpx: (file: File) => Promise<void>;
  onCreateList: (name: string) => void;
}

export function WaypointsScreen({
  lists,
  onToggleVisible,
  onOpenList,
  onShareList,
  onDeleteList,
  onImportGpx,
  onCreateList,
}: WaypointsScreenProps) {
  const [menuListId, setMenuListId] = useState<string | null>(null);
  const [fabOpen, setFabOpen] = useState(false);
  const gpxInputRef = useRef<HTMLInputElement>(null);

  const handleGpx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await onImportGpx(file);
  };

  return (
    <div className="screen-body">
      <div className="container" style={{ paddingBottom: 88 }}>
        {lists.map((list) => (
          <div
            key={list.id}
            className="card"
            style={{ display: 'flex', alignItems: 'center', gap: 12 }}
          >
            <input
              type="checkbox"
              checked={list.visible}
              onChange={() => onToggleVisible(list)}
              style={{ width: 20, height: 20, accentColor: 'var(--primary)' }}
            />
            <div style={{ flex: 1, cursor: 'pointer' }} onClick={() => onOpenList(list)}>
              <div style={{ fontWeight: 600, fontSize: 15 }}>
                {list.name}{' '}
                {list.isCustom && (
                  <span className="badge" style={{ marginLeft: 6 }}>
                    Custom
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {list.waypoints.length} waypoint{list.waypoints.length === 1 ? '' : 's'}
              </div>
            </div>
            <button
              className="icon-btn"
              onClick={() => setMenuListId(menuListId === list.id ? null : list.id)}
            >
              <MoreVertical size={20} />
            </button>

            {menuListId === list.id && (
              <div className="modal-backdrop" onClick={() => setMenuListId(null)}>
                <div className="modal-card" onClick={(e) => e.stopPropagation()}>
                  <h3 style={{ marginTop: 0 }}>{list.name}</h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <button
                      className="btn btn-outline"
                      onClick={() => {
                        setMenuListId(null);
                        onOpenList(list);
                      }}
                    >
                      View / Edit Waypoints
                    </button>
                    <button
                      className="btn btn-outline"
                      onClick={() => {
                        setMenuListId(null);
                        onShareList(list);
                      }}
                    >
                      <Share2 size={16} /> Share GPX
                    </button>
                    {!list.isCustom && (
                      <button
                        className="btn btn-danger"
                        onClick={() => {
                          setMenuListId(null);
                          onDeleteList(list);
                        }}
                      >
                        <Trash2 size={16} /> Delete List
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      <input
        ref={gpxInputRef}
        type="file"
        accept=".gpx,.xml"
        style={{ display: 'none' }}
        onChange={handleGpx}
      />

      {fabOpen && (
        <div className="modal-backdrop" onClick={() => setFabOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Add Waypoint List</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                className="btn btn-primary"
                onClick={() => {
                  setFabOpen(false);
                  gpxInputRef.current?.click();
                }}
              >
                <FileUp size={18} /> Import GPX File
              </button>
              <button
                className="btn btn-outline"
                onClick={() => {
                  setFabOpen(false);
                  const name = prompt('New Waypoint List Name:');
                  if (name && name.trim()) onCreateList(name.trim());
                }}
              >
                <Plus size={18} /> Create Empty List
              </button>
            </div>
          </div>
        </div>
      )}

      <button className="fab" onClick={() => setFabOpen(true)} aria-label="Add Waypoint List">
        <Plus size={26} />
      </button>
    </div>
  );
}
