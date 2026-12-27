import { HardDrive, MapPin } from 'lucide-react';
import type { AppSettings, DistanceUnits, ImageSizeLimit, ScreenName } from '../types';

interface SettingsScreenProps {
  settings: AppSettings;
  onUpdate: (next: AppSettings) => void;
  onNavigate: (screen: ScreenName) => void;
}

const IMAGE_SIZE_OPTIONS: { value: ImageSizeLimit; label: string }[] = [
  { value: 'unlimited', label: 'Unlimited / Original (No Restriction — Supports Large)' },
  { value: '64', label: '64 MP' },
  { value: '32', label: '32 MP' },
  { value: '16', label: '16 MP' },
  { value: '8', label: '8 MP' },
  { value: '4', label: '4 MP (Low Memory)' },
];

export function SettingsScreen({ settings, onUpdate, onNavigate }: SettingsScreenProps) {
  return (
    <div className="screen-body">
      <div className="container">
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <HardDrive size={20} color="#00695c" />
            <div>
              <div style={{ fontWeight: 600 }}>Offline Tiles &amp; Storage</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Manage cached tiles and export saved areas as PDF or KMZ
              </div>
            </div>
          </div>
          <button
            className="btn btn-outline"
            style={{ width: '100%' }}
            onClick={() => onNavigate('offline_tiles')}
          >
            Open Offline Tiles &amp; Storage
          </button>
        </div>

        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <MapPin size={20} color="#6a1b9a" />
            <div>
              <div style={{ fontWeight: 600 }}>Waypoints</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Manage custom waypoints and imported GPX lists
              </div>
            </div>
          </div>
          <button
            className="btn btn-outline"
            style={{ width: '100%' }}
            onClick={() => onNavigate('waypoints')}
          >
            Manage Waypoints
          </button>
        </div>

        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontWeight: 600 }}>Disable Screen Timeout</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Keep screen awake while viewing Map or Compass
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.disableScreenTimeout}
              onChange={(e) =>
                onUpdate({ ...settings, disableScreenTimeout: e.target.checked })
              }
              style={{ width: 20, height: 20, accentColor: 'var(--primary)' }}
            />
          </div>
        </div>

        <div className="card">
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Distance Units</div>
          <select
            className="input"
            value={settings.distanceUnits}
            onChange={(e) =>
              onUpdate({ ...settings, distanceUnits: e.target.value as DistanceUnits })
            }
          >
            <option value="metric">Metric (meters, kilometers)</option>
            <option value="imperial">Imperial (feet, miles)</option>
          </select>
        </div>

        <div className="card">
          <div style={{ fontWeight: 600, marginBottom: 4 }}>Import Image Size</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>
            Size restrictions are removed by default so large images and high-DPI PDFs import at full resolution.
          </div>
          <select
            className="input"
            value={settings.importImageSize}
            onChange={(e) =>
              onUpdate({ ...settings, importImageSize: e.target.value as ImageSizeLimit })
            }
          >
            {IMAGE_SIZE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="card">
          <div style={{ fontWeight: 600, marginBottom: 4 }}>Overlay Image Size</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>
            Unrestricted by default to render full-resolution large overlays on the map.
          </div>
          <select
            className="input"
            value={settings.overlayImageSize}
            onChange={(e) =>
              onUpdate({ ...settings, overlayImageSize: e.target.value as ImageSizeLimit })
            }
          >
            {IMAGE_SIZE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="card">
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Backup and Restore</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>
            Backup all overlays &amp; waypoints to MapOverBackup.dat, restore, or bulk export.
          </div>
          <button className="btn btn-outline" onClick={() => onNavigate('backup')}>
            Open Backup &amp; Restore
          </button>
        </div>
      </div>
    </div>
  );
}
