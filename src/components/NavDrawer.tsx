import {
  Compass,
  FolderArchive,
  Home,
  Layers,
  Map as MapIcon,
  PlusCircle,
  Settings,
  X,
} from 'lucide-react';
import type { ScreenName } from '../types';
import { LayerMapLogo } from './LayerMapLogo';

interface NavDrawerProps {
  open: boolean;
  currentScreen: ScreenName;
  onClose: () => void;
  onNavigate: (screen: ScreenName) => void;
}

const ITEMS: { screen: ScreenName; label: string; icon: typeof MapIcon }[] = [
  { screen: 'home', label: 'Main Menu', icon: Home },
  { screen: 'map', label: 'Map', icon: MapIcon },
  { screen: 'create_overlay', label: 'Create Overlay', icon: PlusCircle },
  { screen: 'overlays', label: 'Overlays', icon: Layers },
  { screen: 'compass', label: 'Compass', icon: Compass },
  { screen: 'settings', label: 'Settings', icon: Settings },
  { screen: 'backup', label: 'Backup & Restore', icon: FolderArchive },
];

export function NavDrawer({ open, currentScreen, onClose, onNavigate }: NavDrawerProps) {
  if (!open) return null;

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer-panel">
        <div
          className="drawer-header"
          onClick={() => {
            onNavigate('home');
            onClose();
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <LayerMapLogo size={36} />
              <h2 style={{ margin: 0 }}>LayerMap</h2>
            </div>
            <button
              className="icon-btn"
              style={{ color: '#fff' }}
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              aria-label="Close drawer"
            >
              <X size={20} />
            </button>
          </div>
        </div>
        <div className="drawer-items">
          {ITEMS.map((item) => {
            const Icon = item.icon;
            const active = currentScreen === item.screen;
            return (
              <button
                key={item.screen}
                className={`drawer-item ${active ? 'active' : ''}`}
                onClick={() => {
                  onNavigate(item.screen);
                  onClose();
                }}
              >
                <Icon size={20} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </aside>
    </>
  );
}
