import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Edit2,
  ExternalLink,
  Map as MapIcon,
  MapPin,
  MoreVertical,
  Navigation,
  Plus,
  Target,
  Trash2,
} from 'lucide-react';
import type { DistanceUnits, GeoPoint, Waypoint, WaypointList } from '../types';
import { formatDistance, haversineDistanceMeters } from '../utils/geoMath';

interface WaypointListDetailScreenProps {
  list: WaypointList;
  targetWaypointId: string | null;
  userLocation: GeoPoint | null;
  distanceUnits: DistanceUnits;
  onSetTarget: (wptId: string | null) => void;
  onViewOnMap: (wpt: Waypoint) => void;
  onSaveWaypoint: (wpt: Waypoint) => void;
  onDeleteWaypoint: (wptId: string) => void;
}

export function WaypointListDetailScreen({
  list,
  targetWaypointId,
  userLocation,
  distanceUnits,
  onSetTarget,
  onViewOnMap,
  onSaveWaypoint,
  onDeleteWaypoint,
}: WaypointListDetailScreenProps) {
  const [sortBy, setSortBy] = useState<'name' | 'desc'>('name');
  const [menuWpt, setMenuWpt] = useState<Waypoint | null>(null);
  const [editWpt, setEditWpt] = useState<Waypoint | null>(null);

  const sorted = useMemo(() => {
    return [...list.waypoints].sort((a, b) =>
      sortBy === 'name'
        ? a.name.localeCompare(b.name)
        : a.description.localeCompare(b.description)
    );
  }, [list.waypoints, sortBy]);

  return (
    <div className="screen-body">
      <div className="container" style={{ paddingBottom: 88 }}>
        <div
          className="card"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <button
            className="btn btn-outline btn-sm"
            onClick={() => setSortBy((s) => (s === 'name' ? 'desc' : 'name'))}
          >
            <ArrowUpDown size={14} /> Sort by {sortBy === 'name' ? 'Name' : 'Description'}
          </button>
          {targetWaypointId && (
            <button
              className="btn btn-outline btn-sm"
              onClick={() => onSetTarget(null)}
            >
              Clear Target
            </button>
          )}
        </div>

        {sorted.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 24 }}>
            No waypoints in this list. Tap + to add one.
          </div>
        ) : (
          sorted.map((w) => {
            const isTarget = w.id === targetWaypointId;
            return (
              <div
                key={w.id}
                className="card"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  borderColor: isTarget ? '#7b1fa2' : undefined,
                }}
              >
                <div
                  style={{ flex: 1, cursor: 'pointer' }}
                  onClick={() => onSetTarget(w.id)}
                >
                  <div style={{ fontWeight: 600, fontSize: 15 }}>
                    {w.name}{' '}
                    {isTarget && (
                      <span
                        className="badge"
                        style={{ background: '#f3e5f5', color: '#7b1fa2' }}
                      >
                        TARGET
                      </span>
                    )}
                  </div>
                  {w.description && (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {w.description}
                    </div>
                  )}
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                    {w.lat.toFixed(5)}, {w.lng.toFixed(5)}
                    {userLocation &&
                      ` • ${formatDistance(
                        haversineDistanceMeters(userLocation, w),
                        distanceUnits
                      )}`}
                  </div>
                </div>
                <button
                  className="icon-btn"
                  style={{ color: 'var(--danger)' }}
                  title="Delete waypoint"
                  aria-label="Delete waypoint"
                  onClick={() => {
                    if (confirm(`Delete waypoint "${w.name}"?`)) {
                      onDeleteWaypoint(w.id);
                    }
                  }}
                >
                  <Trash2 size={18} />
                </button>
                <button className="icon-btn" onClick={() => setMenuWpt(w)}>
                  <MoreVertical size={20} />
                </button>
              </div>
            );
          })
        )}
      </div>

      <button
        className="fab"
        onClick={() =>
          setEditWpt({
            id: `wpt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: 'New Waypoint',
            description: '',
            lat: userLocation?.lat ?? 42.22,
            lng: userLocation?.lng ?? -71.35,
            createdAt: Date.now(),
          })
        }
        aria-label="Add Waypoint"
      >
        <Plus size={26} />
      </button>

      {menuWpt && (
        <div className="modal-backdrop" onClick={() => setMenuWpt(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{menuWpt.name}</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                className="btn btn-primary"
                onClick={() => {
                  onSetTarget(menuWpt.id);
                  setMenuWpt(null);
                }}
              >
                <Target size={16} /> Set as Target
              </button>
              <button
                className="btn btn-outline"
                onClick={() => {
                  onViewOnMap(menuWpt);
                  setMenuWpt(null);
                }}
              >
                <MapIcon size={16} /> View on Map
              </button>
              <button
                className="btn btn-outline"
                onClick={() => {
                  setEditWpt(menuWpt);
                  setMenuWpt(null);
                }}
              >
                <Edit2 size={16} /> Edit
              </button>
              <a
                className="btn btn-outline"
                href={`https://coord.info/${encodeURIComponent(menuWpt.name)}`}
                target="_blank"
                rel="noreferrer"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={16} /> Send to Geocaching App
              </a>
              <a
                className="btn btn-outline"
                href={`https://www.google.com/maps/search/?api=1&query=${menuWpt.lat},${menuWpt.lng}`}
                target="_blank"
                rel="noreferrer"
                style={{ textDecoration: 'none' }}
              >
                <MapPin size={16} /> Send to Mapping App
              </a>
              <a
                className="btn btn-outline"
                href={`https://www.google.com/maps/dir/?api=1&destination=${menuWpt.lat},${menuWpt.lng}`}
                target="_blank"
                rel="noreferrer"
                style={{ textDecoration: 'none' }}
              >
                <Navigation size={16} /> Send to Navigation App
              </a>
              <button
                className="btn btn-danger"
                onClick={() => {
                  onDeleteWaypoint(menuWpt.id);
                  setMenuWpt(null);
                }}
              >
                <Trash2 size={16} /> Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {editWpt && (
        <div className="modal-backdrop" onClick={() => setEditWpt(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Edit Waypoint</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                className="input"
                placeholder="Name"
                value={editWpt.name}
                onChange={(e) => setEditWpt({ ...editWpt, name: e.target.value })}
              />
              <input
                className="input"
                placeholder="Description"
                value={editWpt.description}
                onChange={(e) => setEditWpt({ ...editWpt, description: e.target.value })}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  type="number"
                  step="any"
                  value={editWpt.lat}
                  onChange={(e) =>
                    setEditWpt({ ...editWpt, lat: parseFloat(e.target.value) || 0 })
                  }
                />
                <input
                  className="input"
                  type="number"
                  step="any"
                  value={editWpt.lng}
                  onChange={(e) =>
                    setEditWpt({ ...editWpt, lng: parseFloat(e.target.value) || 0 })
                  }
                />
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button className="btn btn-outline" onClick={() => setEditWpt(null)}>
                  Cancel
                </button>
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    onSaveWaypoint(editWpt);
                    setEditWpt(null);
                  }}
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
