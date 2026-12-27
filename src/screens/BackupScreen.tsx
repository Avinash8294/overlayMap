import { useRef, useState } from 'react';
import JSZip from 'jszip';
import { Download, Upload } from 'lucide-react';
import type { OverlayWithBlob, WaypointList } from '../types';
import { exportOverlayToKmz } from '../utils/kmz';
import { serializeWaypointListToGpx } from '../utils/gpx';
import { shareOrDownloadBlob } from '../utils/share';
import { createBackupDatBlob, restoreFromBackupDatBlob } from '../utils/storage';

interface BackupScreenProps {
  overlays: OverlayWithBlob[];
  waypointLists: WaypointList[];
  onReloadAll: () => Promise<void>;
}

export function BackupScreen({ overlays, waypointLists, onReloadAll }: BackupScreenProps) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const handleBackup = async () => {
    setBusy(true);
    setStatus('Creating MapOverBackup.dat...');
    try {
      const blob = await createBackupDatBlob();
      await shareOrDownloadBlob(blob, 'MapOverBackup.dat', 'LayerMap Backup');
      setStatus('Backup exported as MapOverBackup.dat');
    } catch (err: any) {
      setStatus(`Backup failed: ${err?.message || err}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setStatus('Restoring from backup...');
    try {
      const res = await restoreFromBackupDatBlob(file);
      await onReloadAll();
      setStatus(
        `Restored ${res.overlaysRestored} overlay(s) and ${res.listsRestored} waypoint list(s).`
      );
    } catch (err: any) {
      setStatus(`Restore failed: ${err?.message || err}`);
    } finally {
      setBusy(false);
    }
  };

  const handleBulkExport = async () => {
    setBusy(true);
    setStatus('Exporting all KMZ and GPX files...');
    try {
      const zip = new JSZip();
      for (const ov of overlays) {
        const kmz = await exportOverlayToKmz(ov);
        const safe = ov.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        zip.file(`${safe}.kmz`, kmz);
      }
      for (const list of waypointLists) {
        const gpx = serializeWaypointListToGpx(list);
        const safe = list.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        zip.file(`${safe}.gpx`, gpx);
      }
      const out = await zip.generateAsync({ type: 'blob' });
      await shareOrDownloadBlob(out, 'MapOver_BulkExport.zip', 'Map Over Bulk Export');
      setStatus('Bulk export completed.');
    } catch (err: any) {
      setStatus(`Bulk export failed: ${err?.message || err}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen-body">
      <div className="container">
        {status && (
          <div className="card" style={{ background: '#e8f5e9', color: 'var(--primary)' }}>
            {status}
          </div>
        )}

        <div className="card">
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Backup</div>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 0 }}>
            Saves all overlays, waypoints, and settings into a single file named{' '}
            <code>MapOverBackup.dat</code>.
          </p>
          <button className="btn btn-primary" disabled={busy} onClick={handleBackup}>
            <Download size={16} /> Create Backup (MapOverBackup.dat)
          </button>
        </div>

        <div className="card">
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Restore</div>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 0 }}>
            Restores overlays and waypoint lists from <code>MapOverBackup.dat</code> without
            removing non-conflicting items.
          </p>
          <input
            ref={restoreInputRef}
            type="file"
            accept=".dat,.zip"
            style={{ display: 'none' }}
            onChange={handleRestore}
          />
          <button
            className="btn btn-outline"
            disabled={busy}
            onClick={() => restoreInputRef.current?.click()}
          >
            <Upload size={16} /> Restore from MapOverBackup.dat
          </button>
        </div>

        <div className="card">
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Bulk Export</div>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 0 }}>
            Exports all {overlays.length} overlay(s) as <code>.kmz</code> and{' '}
            {waypointLists.length} waypoint list(s) as <code>.gpx</code>.
          </p>
          <button className="btn btn-outline" disabled={busy} onClick={handleBulkExport}>
            <Download size={16} /> Bulk Export All Files
          </button>
        </div>
      </div>
    </div>
  );
}
