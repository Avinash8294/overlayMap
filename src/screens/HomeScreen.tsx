import {
  Compass,
  FolderArchive,
  Layers,
  Map as MapIcon,
  PlusCircle,
  Settings,
} from 'lucide-react';
import type { AppSettings, OverlayWithBlob, ScreenName, WaypointList } from '../types';
import { LayerMapLogo } from '../components/LayerMapLogo';

interface HomeScreenProps {
  overlays: OverlayWithBlob[];
  waypointLists: WaypointList[];
  settings: AppSettings;
  onNavigate: (screen: ScreenName) => void;
  onStartCreate: () => void;
}

export function HomeScreen({
  overlays,
  settings,
  onNavigate,
  onStartCreate,
}: HomeScreenProps) {
  const activeOverlays = overlays.filter((o) => o.visible).length;

  const tiles: {
    label: string;
    sub: string;
    icon: typeof MapIcon;
    color: string;
    onClick: () => void;
  }[] = [
    {
      label: 'Map',
      sub: `${activeOverlays} active overlay${activeOverlays === 1 ? '' : 's'}`,
      icon: MapIcon,
      color: '#1b5e20',
      onClick: () => onNavigate('map'),
    },
    {
      label: 'Create',
      sub: 'New image or PDF overlay',
      icon: PlusCircle,
      color: '#e65100',
      onClick: onStartCreate,
    },
    {
      label: 'Overlays',
      sub: `${overlays.length} saved`,
      icon: Layers,
      color: '#0277bd',
      onClick: () => onNavigate('overlays'),
    },
    {
      label: 'Compass',
      sub: settings.targetWaypointId ? 'Target active' : 'Heading & GPS',
      icon: Compass,
      color: '#2e7d32',
      onClick: () => onNavigate('compass'),
    },
    {
      label: 'Settings',
      sub: 'Tiles, waypoints & options',
      icon: Settings,
      color: '#455a64',
      onClick: () => onNavigate('settings'),
    },
    {
      label: 'Backup',
      sub: 'Backup & Restore .dat',
      icon: FolderArchive,
      color: '#5d4037',
      onClick: () => onNavigate('backup'),
    },
  ];

  return (
    <div className="screen-body">
      <div className="container">
        <div
          className="card"
          style={{
            background: 'linear-gradient(135deg, #1b5e20, #2e7d32)',
            color: '#fff',
            border: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 14,
          }}
        >
          <LayerMapLogo size={48} />
          <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: 0.3 }}>LayerMap</div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: 12,
          }}
        >
          {tiles.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.label}
                onClick={t.onClick}
                className="card"
                style={{
                  margin: 0,
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 10,
                    background: `${t.color}18`,
                    color: t.color,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon size={22} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 16 }}>{t.label}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    {t.sub}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
