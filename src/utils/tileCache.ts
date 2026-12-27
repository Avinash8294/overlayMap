import L from 'leaflet';

const TILE_DB_NAME = 'mapover_tile_cache_db';
const TILE_DB_VERSION = 2;
const TILE_STORE = 'tiles';
const AREAS_STORE = 'offline_areas';
const DEFAULT_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days persistent cache

interface CachedTileRecord {
  key: string; // `${layerId}/${z}/${x}/${y}`
  blob: Blob;
  savedAt: number;
}

export interface OfflineAreaRecord {
  id: string;
  name: string;
  layerId: string;
  urlTemplate: string;
  bounds: { north: number; south: number; east: number; west: number };
  minZoom: number;
  maxZoom: number;
  tileCount: number;
  savedAt: number;
}

export interface LayerCacheStat {
  layerId: string;
  count: number;
  totalBytes: number;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openTileDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(TILE_DB_NAME, TILE_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(TILE_STORE)) {
          db.createObjectStore(TILE_STORE, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(AREAS_STORE)) {
          db.createObjectStore(AREAS_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

export async function getCachedTile(key: string): Promise<CachedTileRecord | undefined> {
  try {
    const db = await openTileDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(TILE_STORE, 'readonly');
      const req = tx.objectStore(TILE_STORE).get(key);
      req.onsuccess = () => resolve(req.result as CachedTileRecord | undefined);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return undefined;
  }
}

export async function putCachedTile(key: string, blob: Blob): Promise<void> {
  try {
    const db = await openTileDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(TILE_STORE, 'readwrite');
      const req = tx.objectStore(TILE_STORE).put({
        key,
        blob,
        savedAt: Date.now(),
      } satisfies CachedTileRecord);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore quota or transient IDB errors
  }
}

export async function getTileCacheStats(): Promise<{ count: number; totalBytes: number }> {
  const db = await openTileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TILE_STORE, 'readonly');
    const store = tx.objectStore(TILE_STORE);
    let count = 0;
    let totalBytes = 0;
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        const rec = cursor.value as CachedTileRecord;
        count++;
        totalBytes += rec.blob?.size || 0;
        cursor.continue();
      } else {
        resolve({ count, totalBytes });
      }
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getLayerCacheStats(): Promise<LayerCacheStat[]> {
  const db = await openTileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TILE_STORE, 'readonly');
    const store = tx.objectStore(TILE_STORE);
    const map = new Map<string, { count: number; totalBytes: number }>();
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        const rec = cursor.value as CachedTileRecord;
        const layerId = rec.key.split('/')[0] || 'unknown';
        const cur = map.get(layerId) || { count: 0, totalBytes: 0 };
        cur.count++;
        cur.totalBytes += rec.blob?.size || 0;
        map.set(layerId, cur);
        cursor.continue();
      } else {
        resolve(
          Array.from(map.entries())
            .map(([layerId, v]) => ({ layerId, count: v.count, totalBytes: v.totalBytes }))
            .sort((a, b) => b.totalBytes - a.totalBytes)
        );
      }
    };
    req.onerror = () => reject(req.error);
  });
}

export async function clearLayerTiles(layerId: string): Promise<void> {
  const db = await openTileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TILE_STORE, 'readwrite');
    const store = tx.objectStore(TILE_STORE);
    const prefix = `${layerId}/`;
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        if (String(cursor.key).startsWith(prefix)) {
          cursor.delete();
        }
        cursor.continue();
      } else {
        resolve();
      }
    };
    req.onerror = () => reject(req.error);
  });
}

export async function clearTileCache(): Promise<void> {
  const db = await openTileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TILE_STORE, 'readwrite');
    const req = tx.objectStore(TILE_STORE).clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function saveOfflineAreaRecord(record: OfflineAreaRecord): Promise<void> {
  const db = await openTileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AREAS_STORE, 'readwrite');
    const req = tx.objectStore(AREAS_STORE).put(record);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function getAllOfflineAreas(): Promise<OfflineAreaRecord[]> {
  const db = await openTileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AREAS_STORE, 'readonly');
    const req = tx.objectStore(AREAS_STORE).getAll();
    req.onsuccess = () => {
      const rows = (req.result || []) as OfflineAreaRecord[];
      resolve(rows.sort((a, b) => b.savedAt - a.savedAt));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteOfflineAreaRecord(id: string): Promise<void> {
  const db = await openTileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AREAS_STORE, 'readwrite');
    const req = tx.objectStore(AREAS_STORE).delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export function resolveTileUrl(template: string, x: number, y: number, z: number): string {
  const subs = ['0', '1', '2', '3'];
  const s = subs[Math.abs(x + y) % subs.length];
  return template
    .replace('{s}', s)
    .replace('{x}', String(x))
    .replace('{y}', String(y))
    .replace('{z}', String(z));
}

export class CachedTileLayer extends L.TileLayer {
  private layerId: string;

  constructor(
    urlTemplate: string,
    layerId: string,
    options?: L.TileLayerOptions
  ) {
    super(urlTemplate, options);
    this.layerId = layerId;
  }

  override createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const tile = document.createElement('img');
    tile.alt = '';
    tile.setAttribute('role', 'presentation');
    tile.crossOrigin = 'anonymous';

    const key = `${this.layerId}/${coords.z}/${coords.x}/${coords.y}`;
    const url = this.getTileUrl(coords);

    let revoked = false;
    let objectUrl: string | null = null;
    const cleanup = () => {
      if (objectUrl && !revoked) {
        revoked = true;
        URL.revokeObjectURL(objectUrl);
      }
    };

    (async () => {
      const cached = await getCachedTile(key);
      if (cached) {
        objectUrl = URL.createObjectURL(cached.blob);
        tile.onload = () => {
          cleanup();
          done(undefined, tile);
        };
        tile.onerror = () => {
          cleanup();
          done(undefined, tile);
        };
        tile.src = objectUrl;

        if (Date.now() - cached.savedAt > DEFAULT_TTL_MS && navigator.onLine) {
          fetch(url)
            .then((r) => (r.ok ? r.blob() : null))
            .then((b) => (b ? putCachedTile(key, b) : undefined))
            .catch(() => {});
        }
        return;
      }

      try {
        const resp = await fetch(url);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const blob = await resp.blob();
        await putCachedTile(key, blob);
        objectUrl = URL.createObjectURL(blob);
        tile.onload = () => {
          cleanup();
          done(undefined, tile);
        };
        tile.onerror = () => {
          cleanup();
          done(undefined, tile);
        };
        tile.src = objectUrl;
      } catch (err) {
        tile.onload = () => done(undefined, tile);
        tile.onerror = (e) => done(e as unknown as Error, tile);
        tile.src = url;
      }
    })();

    return tile;
  }
}

export function lngToTileX(lng: number, z: number): number {
  return Math.floor(((lng + 180) / 360) * Math.pow(2, z));
}

export function latToTileY(lat: number, z: number): number {
  const rad = (lat * Math.PI) / 180;
  return Math.floor(
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) *
      Math.pow(2, z)
  );
}

export function enumerateTilesInBounds(
  bounds: L.LatLngBounds,
  minZoom: number,
  maxZoom: number,
  maxTiles = 600
): { x: number; y: number; z: number }[] {
  const list: { x: number; y: number; z: number }[] = [];
  const north = Math.min(85, bounds.getNorth());
  const south = Math.max(-85, bounds.getSouth());
  const west = bounds.getWest();
  const east = bounds.getEast();

  for (let z = minZoom; z <= maxZoom; z++) {
    const xMin = Math.max(0, lngToTileX(west, z));
    const xMax = Math.min(Math.pow(2, z) - 1, lngToTileX(east, z));
    const yMin = Math.max(0, latToTileY(north, z));
    const yMax = Math.min(Math.pow(2, z) - 1, latToTileY(south, z));

    for (let x = xMin; x <= xMax; x++) {
      for (let y = yMin; y <= yMax; y++) {
        list.push({ x, y, z });
        if (list.length >= maxTiles) return list;
      }
    }
  }
  return list;
}

export async function downloadTilesForOffline(
  urlTemplate: string,
  layerId: string,
  tiles: { x: number; y: number; z: number }[],
  onProgress: (done: number, total: number) => void,
  shouldCancel: () => boolean
): Promise<{ downloaded: number; skipped: number }> {
  let downloaded = 0;
  let skipped = 0;
  const total = tiles.length;

  const CONCURRENCY = 6;
  let index = 0;

  async function worker() {
    while (index < total && !shouldCancel()) {
      const i = index++;
      const { x, y, z } = tiles[i];
      const key = `${layerId}/${z}/${x}/${y}`;
      const existing = await getCachedTile(key);
      if (existing) {
        skipped++;
      } else {
        try {
          const url = resolveTileUrl(urlTemplate, x, y, z);
          const resp = await fetch(url);
          if (resp.ok) {
            const blob = await resp.blob();
            await putCachedTile(key, blob);
            downloaded++;
          }
        } catch {
          // Ignore individual tile fetch failure
        }
      }
      onProgress(Math.min(total, downloaded + skipped), total);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  return { downloaded, skipped };
}
