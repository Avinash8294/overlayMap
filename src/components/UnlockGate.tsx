import { useRef, useState } from 'react';
import { LayerMapLogo } from './LayerMapLogo';

const UNLOCK_STORAGE_KEY = 'layermap_unlocked_v1';
const REQUIRED_TAPS = 8;

interface UnlockGateProps {
  children: React.ReactNode;
}

export function UnlockGate({ children }: UnlockGateProps) {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    try {
      return localStorage.getItem(UNLOCK_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const tapCountRef = useRef(0);

  if (unlocked) {
    return <>{children}</>;
  }

  const handleLogoTap = () => {
    tapCountRef.current += 1;
    if (tapCountRef.current >= REQUIRED_TAPS) {
      try {
        localStorage.setItem(UNLOCK_STORAGE_KEY, 'true');
      } catch {
        // Ignore storage write errors
      }
      setUnlocked(true);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: '#f4f6f4',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        textAlign: 'center',
        paddingTop: 'calc(24px + env(safe-area-inset-top, 0px))',
      }}
    >
      <div
        onClick={handleLogoTap}
        style={{
          cursor: 'pointer',
          marginBottom: 22,
          userSelect: 'none',
          WebkitTapHighlightColor: 'transparent',
        }}
      >
        <LayerMapLogo size={76} />
      </div>
      <div
        style={{
          fontSize: 18,
          fontWeight: 600,
          color: '#1a1f1a',
          maxWidth: 300,
          lineHeight: 1.4,
        }}
      >
        Currently not supported on this device
      </div>
    </div>
  );
}
