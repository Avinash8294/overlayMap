import JSZip from 'jszip';
import type { AppSettings, OverlayWithBlob, WaypointList } from '../types';
import { exportOverlayToKmz, parseKmzFile } from './kmz';
import { parseGpxXml, serializeWaypointListToGpx } from './gpx';

const DB_NAME = 'mapover_pro_db';
const DB_VERSION = 2;
const STORE_OVERLAYS = 'overlays';
const STORE_WAYPOINTS = 'waypoint_lists';
const STORE_META = 'meta';

export const DEFAULT_SETTINGS: AppSettings = {
  disableScreenTimeout: false,
  distanceUnits: 'metric',
  importImageSize: 'unlimited', // Size restrictions removed by default to support large images
  overlayImageSize: 'unlimited', // Size restrictions removed by default to support large overlays
  mapType: 'road',
  mapStyle: 'normal',
  overlayOpacity: 0.78,
  targetWaypointId: null,
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_OVERLAYS)) {
        db.createObjectStore(STORE_OVERLAYS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_WAYPOINTS)) {
        db.createObjectStore(STORE_WAYPOINTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllOverlays(): Promise<OverlayWithBlob[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_OVERLAYS, 'readonly');
  const rows = await txPromise<OverlayWithBlob[]>(tx.objectStore(STORE_OVERLAYS).getAll());
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveOverlay(overlay: OverlayWithBlob): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_OVERLAYS, 'readwrite');
  await txPromise(tx.objectStore(STORE_OVERLAYS).put(overlay));
}

export async function deleteOverlay(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_OVERLAYS, 'readwrite');
  await txPromise(tx.objectStore(STORE_OVERLAYS).delete(id));
}

export async function getAllWaypointLists(): Promise<WaypointList[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_WAYPOINTS, 'readonly');
  const rows = await txPromise<WaypointList[]>(tx.objectStore(STORE_WAYPOINTS).getAll());
  return rows.sort((a, b) => {
    if (a.isCustom && !b.isCustom) return -1;
    if (!a.isCustom && b.isCustom) return 1;
    return a.name.localeCompare(b.name);
  });
}

export async function saveWaypointList(list: WaypointList): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_WAYPOINTS, 'readwrite');
  await txPromise(tx.objectStore(STORE_WAYPOINTS).put(list));
}

export async function deleteWaypointList(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_WAYPOINTS, 'readwrite');
  await txPromise(tx.objectStore(STORE_WAYPOINTS).delete(id));
}

export async function getSettings(): Promise<AppSettings> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readonly');
  const row = await txPromise<{ key: string; value: AppSettings } | undefined>(
    tx.objectStore(STORE_META).get('settings')
  );
  return { ...DEFAULT_SETTINGS, ...(row?.value || {}) };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readwrite');
  await txPromise(tx.objectStore(STORE_META).put({ key: 'settings', value: settings }));
}

export async function seedInitialDataIfNeeded(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readonly');
  const seeded = await txPromise<{ key: string; value: boolean } | undefined>(
    tx.objectStore(STORE_META).get('seeded_v1')
  );
  if (seeded?.value) return;

  const existingLists = await getAllWaypointLists();
  if (!existingLists.some((l) => l.isCustom)) {
    const now = Date.now();
    await saveWaypointList({
      id: 'my_waypoints',
      name: 'My Waypoints',
      isCustom: true,
      visible: true,
      waypoints: [],
      createdAt: now,
      updatedAt: now,
    });
  }

  try {
    const ovResp = await fetch('/samples/sample_overlay.kmz');
    if (ovResp.ok) {
      const ovBlob = await ovResp.blob();
      const overlay = await parseKmzFile(ovBlob, 'Sample Overlay');
      await saveOverlay(overlay);
    }
  } catch {
    // Ignore if offline or missing
  }

  try {
    const gpxResp = await fetch('/samples/sample_waypoint_list.gpx');
    if (gpxResp.ok) {
      const gpxText = await gpxResp.text();
      const list = parseGpxXml(gpxText, 'Sample Waypoint List');
      await saveWaypointList(list);
    }
  } catch {
    // Ignore
  }

  const writeTx = db.transaction(STORE_META, 'readwrite');
  await txPromise(writeTx.objectStore(STORE_META).put({ key: 'seeded_v1', value: true }));
}

export async function createBackupDatBlob(): Promise<Blob> {
  const [overlays, lists, settings] = await Promise.all([
    getAllOverlays(),
    getAllWaypointLists(),
    getSettings(),
  ]);

  const zip = new JSZip();
  zip.file('settings.json', JSON.stringify(settings, null, 2));

  const ovFolder = zip.folder('overlays');
  for (const ov of overlays) {
    const kmzBlob = await exportOverlayToKmz(ov);
    const safeName = ov.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    ovFolder?.file(`${safeName}__${ov.id}.kmz`, kmzBlob);
  }

  const wptFolder = zip.folder('waypoints');
  for (const list of lists) {
    const gpxText = serializeWaypointListToGpx(list);
    const safeName = list.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    wptFolder?.file(
      `${safeName}__${list.isCustom ? 'custom' : 'gpx'}__${list.id}.gpx`,
      gpxText
    );
  }

  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

export async function restoreFromBackupDatBlob(
  blob: Blob
): Promise<{ overlaysRestored: number; listsRestored: number }> {
  const zip = await JSZip.loadAsync(blob);
  let overlaysRestored = 0;
  let listsRestored = 0;

  const existingOverlays = await getAllOverlays();
  const existingLists = await getAllWaypointLists();

  for (const [path, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    if (path.startsWith('overlays/') && path.toLowerCase().endsWith('.kmz')) {
      const kmzBlob = await entry.async('blob');
      const parsed = await parseKmzFile(kmzBlob);
      const match = existingOverlays.find((o) => o.name === parsed.name);
      if (match) parsed.id = match.id;
      await saveOverlay(parsed);
      overlaysRestored++;
    } else if (path.startsWith('waypoints/') && path.toLowerCase().endsWith('.gpx')) {
      const gpxText = await entry.async('text');
      const isCustom = path.includes('__custom__');
      const parsed = parseGpxXml(gpxText, isCustom ? 'My Waypoints' : 'Imported Waypoints');
      parsed.isCustom = isCustom;
      const match = existingLists.find(
        (l) => (isCustom && l.isCustom) || l.name === parsed.name
      );
      if (match) parsed.id = match.id;
      await saveWaypointList(parsed);
      listsRestored++;
    }
  }

  const settingsFile = zip.file('settings.json');
  if (settingsFile) {
    try {
      const s = JSON.parse(await settingsFile.async('text'));
      await saveSettings({ ...DEFAULT_SETTINGS, ...s });
    } catch {
      // Ignore malformed settings
    }
  }

  return { overlaysRestored, listsRestored };
}
