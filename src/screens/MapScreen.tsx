import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  CloudDownload,
  Copy,
  Crosshair,
  Edit2,
  ExternalLink,
  FileDown,
  Layers,
  MapPin,
  MapPinned,
  Navigation,
  Ruler,
  Search,
  Target,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  GeoPoint,
  MapStyle,
  MapType,
  OverlayWithBlob,
  Waypoint,
  WaypointList,
} from '../types';
import { formatDistance, haversineDistanceMeters } from '../utils/geoMath';
import { formatBytes } from '../utils/imageEngine';
import {
  exportSatelliteMapToKmz,
  exportSatelliteMapToPdf,
} from '../utils/mapPdfExport';
import { shareOrDownloadBlob } from '../utils/share';
import {
  CachedTileLayer,
  clearTileCache,
  downloadTilesForOffline,
  enumerateTilesInBounds,
  getTileCacheStats,
  saveOfflineAreaRecord,
} from '../utils/tileCache';
import { RotatedImageOverlay } from '../components/RotatedImageOverlay';

interface MapScreenProps {
  overlays: OverlayWithBlob[];
  waypointLists: WaypointList[];
  settings: AppSettings;
  userLocation: GeoPoint | null;
  previewOverlay?: OverlayWithBlob | null;
  focusLatLng?: { lat: number; lng: number; zoom?: number } | null;
  onUpdateSettings: (next: AppSettings) => void;
  onCreateCustomWaypoint: (lat: number, lng: number, name: string, desc: string) => void;
  onEditWaypoint: (listId: string, wpt: Waypoint) => void;
  onDeleteWaypoint: (listId: string, wptId: string) => void;
  onRequestLocation: () => void;
}

function getTileConfig(
  mapType: MapType,
  mapStyle: MapStyle
): { url: string; attr: string; layerId: string; subdomains: string[] } {
  if (mapType === 'satellite') {
    return {
      url: 'https://mt{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
      attr: 'Google Satellite',
      layerId: 'google_satellite',
      subdomains: ['0', '1', '2', '3'],
    };
  }
  if (mapType === 'hybrid') {
    return {
      url: 'https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
      attr: 'Google Hybrid',
      layerId: 'google_hybrid',
      subdomains: ['0', '1', '2', '3'],
    };
  }
  if (mapType === 'terrain') {
    return {
      url: 'https://mt{s}.google.com/vt/lyrs=p&x={x}&y={y}&z={z}',
      attr: 'Google Terrain',
      layerId: 'google_terrain',
      subdomains: ['0', '1', '2', '3'],
    };
  }
  if (mapStyle === 'no_pois') {
    return {
      url: 'https://{s}.basemaps.cartocdn.com/light_nolabels/{z}/{x}/{y}{r}.png',
      attr: 'CartoDB No POIs',
      layerId: 'carto_nopois',
      subdomains: ['a', 'b', 'c', 'd'],
    };
  }
  return {
    url: 'https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
    attr: 'Google Road',
    layerId: 'google_road',
    subdomains: ['0', '1', '2', '3'],
  };
}

function makeMarkerIcon(color: string) {
  return L.divIcon({
    className: '',
    iconSize: [24, 32],
    iconAnchor: [12, 32],
    html: `<svg width="24" height="32" viewBox="0 0 24 32"><path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 20 12 20s12-11 12-20C24 5.4 18.6 0 12 0z" fill="${color}" stroke="#fff" stroke-width="2"/><circle cx="12" cy="12" r="4.5" fill="#fff"/></svg>`,
  });
}

function makeMeasureHandleIcon(isFirst: boolean) {
  const color = isFirst ? '#1b5e20' : '#ff6f00';
  return L.divIcon({
    className: '',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    html: `<div style="width:22px;height:22px;border-radius:50%;background:${color};border:3px solid #fff;box-shadow:0 1px 5px rgba(0,0,0,0.45);cursor:grab;"></div>`,
  });
}

function computePolylineMeters(pts: GeoPoint[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += haversineDistanceMeters(pts[i - 1], pts[i]);
  }
  return total;
}

function computePolygonSqMeters(pts: GeoPoint[]): number {
  if (pts.length < 3) return 0;
  const latAvg = pts.reduce((s, p) => s + p.lat, 0) / pts.length;
  const lngAvg = pts.reduce((s, p) => s + p.lng, 0) / pts.length;
  const cosLat = Math.cos((latAvg * Math.PI) / 180);
  const local = pts.map((p) => ({
    x: (p.lng - lngAvg) * 111320 * cosLat,
    y: (p.lat - latAvg) * 111320,
  }));
  let sum = 0;
  for (let i = 0; i < local.length; i++) {
    const a = local[i];
    const b = local[(i + 1) % local.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

export function MapScreen({
  overlays,
  waypointLists,
  settings,
  userLocation,
  previewOverlay = null,
  focusLatLng = null,
  onUpdateSettings,
  onCreateCustomWaypoint,
  onEditWaypoint,
  onDeleteWaypoint,
  onRequestLocation,
}: MapScreenProps) {
  const mapDivRef = useRef<HTMLDivElement>(null);
  const [mapInstance, setMapInstance] = useState<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const measureLayerRef = useRef<L.LayerGroup | null>(null);
  const userMarkerRef = useRef<L.CircleMarker | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [layersModalOpen, setLayersModalOpen] = useState(false);
  const [offlineModalOpen, setOfflineModalOpen] = useState(false);
  const [cacheStats, setCacheStats] = useState<{ count: number; totalBytes: number }>({
    count: 0,
    totalBytes: 0,
  });
  const [zoomDepth, setZoomDepth] = useState(2);
  const [offlineScope, setOfflineScope] = useState<'overlay' | 'viewport'>('overlay');
  const [downloadingOffline, setDownloadingOffline] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<'pdf' | 'kmz'>('pdf');
  const [exportDpiScale, setExportDpiScale] = useState(2);
  const [exportQuality, setExportQuality] = useState(0.92);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [offlineProgress, setOfflineProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const cancelOfflineRef = useRef(false);

  // One-shot "Open clicked location in Google Maps" mode
  const [openGmapsMode, setOpenGmapsMode] = useState(false);
  const openGmapsModeRef = useRef(openGmapsMode);
  openGmapsModeRef.current = openGmapsMode;

  // Measure Distance & Area state (works on both Map & Preview)
  const [measureOpen, setMeasureOpen] = useState(false);
  const [measureMode, setMeasureMode] = useState<'distance' | 'area'>('distance');
  const [measurePoints, setMeasurePoints] = useState<GeoPoint[]>([]);
  const measureOpenRef = useRef(measureOpen);
  measureOpenRef.current = measureOpen;

  // Selected waypoint for info sheet
  const [selectedWpt, setSelectedWpt] = useState<{ listId: string; wpt: Waypoint } | null>(
    null
  );
  // Create/Edit waypoint modal
  const [wptModal, setWptModal] = useState<{
    mode: 'create' | 'edit';
    listId?: string;
    wptId?: string;
    lat: number;
    lng: number;
    name: string;
    desc: string;
  } | null>(null);
  const [copiedCoords, setCopiedCoords] = useState(false);

  const handleCopyCoords = async (lat: number, lng: number) => {
    const text = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedCoords(true);
    setTimeout(() => setCopiedCoords(false), 1800);
  };

  const activeOverlays = useMemo(() => {
    if (previewOverlay) return [previewOverlay];
    return overlays.filter((o) => o.visible);
  }, [overlays, previewOverlay]);

  const allVisibleWaypoints = useMemo(() => {
    if (previewOverlay) return [];
    const items: { listId: string; isCustom: boolean; wpt: Waypoint }[] = [];
    for (const list of waypointLists) {
      if (!list.visible) continue;
      for (const wpt of list.waypoints) {
        items.push({ listId: list.id, isCustom: list.isCustom, wpt });
      }
    }
    return items;
  }, [waypointLists, previewOverlay]);

  const targetWaypoint = useMemo(() => {
    if (!settings.targetWaypointId) return null;
    for (const list of waypointLists) {
      const found = list.waypoints.find((w) => w.id === settings.targetWaypointId);
      if (found) return found;
    }
    return null;
  }, [waypointLists, settings.targetWaypointId]);

  // Initialize Leaflet map
  useEffect(() => {
    if (!mapDivRef.current) return;

    const firstOv = activeOverlays[0];
    const initialCenter: [number, number] = focusLatLng
      ? [focusLatLng.lat, focusLatLng.lng]
      : firstOv
      ? [
          (firstOv.latLonBox.north + firstOv.latLonBox.south) / 2,
          (firstOv.latLonBox.east + firstOv.latLonBox.west) / 2,
        ]
      : userLocation
      ? [userLocation.lat, userLocation.lng]
      : [42.22, -71.35];

    const map = L.map(mapDivRef.current, {
      center: initialCenter,
      zoom: focusLatLng?.zoom || 14,
      zoomControl: false,
    });

    markersLayerRef.current = L.layerGroup().addTo(map);
    measureLayerRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (openGmapsModeRef.current) {
        const url = `https://www.google.com/maps/search/?api=1&query=${e.latlng.lat},${e.latlng.lng}`;
        window.open(url, '_blank', 'noopener,noreferrer');
        setOpenGmapsMode(false);
        return;
      }
      if (!measureOpenRef.current) return;
      setMeasurePoints((prev) => [...prev, { lat: e.latlng.lat, lng: e.latlng.lng }]);
    });

    // Long-press (contextmenu) to create new custom waypoint
    map.on('contextmenu', (e: L.LeafletMouseEvent) => {
      if (previewOverlay) return;
      setWptModal({
        mode: 'create',
        lat: e.latlng.lat,
        lng: e.latlng.lng,
        name: 'Custom Waypoint',
        desc: '',
      });
    });

    setMapInstance(map);

    return () => {
      map.remove();
      setMapInstance(null);
      tileLayerRef.current = null;
      markersLayerRef.current = null;
      measureLayerRef.current = null;
      userMarkerRef.current = null;
    };
  }, []);

  // Update focus if requested
  useEffect(() => {
    if (mapInstance && focusLatLng) {
      mapInstance.setView([focusLatLng.lat, focusLatLng.lng], focusLatLng.zoom || 15);
    }
  }, [mapInstance, focusLatLng]);

  // Update base tile layer
  useEffect(() => {
    if (!mapInstance) return;
    if (tileLayerRef.current) {
      mapInstance.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    const cfg = getTileConfig(settings.mapType, settings.mapStyle);
    tileLayerRef.current = new CachedTileLayer(cfg.url, cfg.layerId, {
      maxZoom: 21,
      subdomains: cfg.subdomains,
      attribution: cfg.attr,
    }).addTo(mapInstance);
  }, [mapInstance, settings.mapType, settings.mapStyle]);

  // Draw measurement line / polygon with per-segment length labels (ft) and draggable points
  useEffect(() => {
    const group = measureLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (measurePoints.length === 0) return;

    const latlngs = measurePoints.map((p) => [p.lat, p.lng] as [number, number]);
    if (measureMode === 'distance' || measurePoints.length < 3) {
      L.polyline(latlngs, { color: '#ff6f00', weight: 3.5 }).addTo(group);
    } else {
      L.polygon(latlngs, {
        color: '#ff6f00',
        weight: 3,
        fillColor: '#ffca28',
        fillOpacity: 0.25,
      }).addTo(group);
    }

    // Per-segment length labels in feet
    const segCount =
      measureMode === 'area' && measurePoints.length >= 3
        ? measurePoints.length
        : Math.max(0, measurePoints.length - 1);

    for (let i = 0; i < segCount; i++) {
      const a = measurePoints[i];
      const b = measurePoints[(i + 1) % measurePoints.length];
      const midLat = (a.lat + b.lat) / 2;
      const midLng = (a.lng + b.lng) / 2;
      const feet = haversineDistanceMeters(a, b) / 0.3048;

      L.marker([midLat, midLng], {
        interactive: false,
        icon: L.divIcon({
          className: '',
          iconSize: [0, 0],
          html: `<div style="transform:translate(-50%,-50%);background:rgba(255,255,255,0.92);color:#1a1f1a;border:1px solid #ff6f00;border-radius:4px;padding:1px 5px;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,0.25);">${feet.toFixed(1)} ft</div>`,
        }),
      }).addTo(group);
    }

    // Draggable vertex handles
    measurePoints.forEach((p, idx) => {
      const marker = L.marker([p.lat, p.lng], {
        draggable: true,
        icon: makeMeasureHandleIcon(idx === 0),
        zIndexOffset: 500,
      });
      marker.on('dragend', () => {
        const ll = marker.getLatLng();
        setMeasurePoints((prev) =>
          prev.map((pt, i) => (i === idx ? { lat: ll.lat, lng: ll.lng } : pt))
        );
      });
      marker.addTo(group);
    });
  }, [measurePoints, measureMode]);

  // Render Waypoints
  useEffect(() => {
    const group = markersLayerRef.current;
    if (!group) return;
    group.clearLayers();

    for (const item of allVisibleWaypoints) {
      const isTarget = item.wpt.id === settings.targetWaypointId;
      const color = isTarget ? '#7b1fa2' : item.isCustom ? '#1976d2' : '#d32f2f';
      const marker = L.marker([item.wpt.lat, item.wpt.lng], {
        icon: makeMarkerIcon(color),
      });
      marker.on('click', () => {
        setSelectedWpt({ listId: item.listId, wpt: item.wpt });
      });
      marker.bindTooltip(item.wpt.name, { direction: 'top', offset: [0, -26] });
      marker.addTo(group);
    }
  }, [allVisibleWaypoints, settings.targetWaypointId]);

  // Render User Location dot
  useEffect(() => {
    if (!mapInstance || !userLocation) return;
    if (userMarkerRef.current) {
      userMarkerRef.current.setLatLng([userLocation.lat, userLocation.lng]);
    } else {
      userMarkerRef.current = L.circleMarker([userLocation.lat, userLocation.lng], {
        radius: 8,
        color: '#fff',
        weight: 2.5,
        fillColor: '#1976d2',
        fillOpacity: 1,
      }).addTo(mapInstance);
    }
  }, [mapInstance, userLocation]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim() || !mapInstance) return;
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
          searchQuery.trim()
        )}`
      );
      const data = await resp.json();
      if (Array.isArray(data) && data.length > 0) {
        mapInstance.setView([parseFloat(data[0].lat), parseFloat(data[0].lon)], 15);
        setSearchOpen(false);
      } else {
        alert('Place not found.');
      }
    } catch {
      alert('Search failed.');
    }
  };

  const styleClass =
    settings.mapType === 'road' ? `map-style-${settings.mapStyle}` : '';

  const distMeters = computePolylineMeters(measurePoints);
  const perimMeters =
    measurePoints.length >= 3
      ? distMeters + haversineDistanceMeters(measurePoints[measurePoints.length - 1], measurePoints[0])
      : distMeters;
  const areaSqM = computePolygonSqMeters(measurePoints);
  const areaSqFt = areaSqM / 0.09290304;

  return (
    <div className={`screen-body-full ${styleClass}`}>
      <div ref={mapDivRef} style={{ width: '100%', height: '100%' }} />

      {/* Render active rotated overlays */}
      {activeOverlays.map((ov) => (
        <RotatedImageOverlay
          key={ov.id}
          map={mapInstance}
          overlay={ov}
          opacity={settings.overlayOpacity}
        />
      ))}

      {/* Top-right floating map controls */}
      <div
        style={{
          position: 'absolute',
          top: 12,
          right: 12,
          zIndex: 950,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <button
          className="btn btn-outline"
          style={{ padding: 10, boxShadow: '0 2px 6px rgba(0,0,0,0.2)' }}
          onClick={() => setSearchOpen((s) => !s)}
          title="Search place"
        >
          <Search size={18} />
        </button>
        <button
          className="btn btn-outline"
          style={{
            padding: 10,
            boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
            color: measureOpen ? '#fff' : '#e65100',
            background: measureOpen ? '#e65100' : '#fff',
            borderColor: measureOpen ? '#e65100' : 'var(--primary)',
          }}
          onClick={() => {
            setMeasureOpen((o) => !o);
            setOpenGmapsMode(false);
          }}
          title="Measure Distance & Area"
        >
          <Ruler size={18} />
        </button>
        <button
          className="btn btn-outline"
          style={{
            padding: 10,
            boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
            color: openGmapsMode ? '#fff' : '#1565c0',
            background: openGmapsMode ? '#1565c0' : '#fff',
            borderColor: openGmapsMode ? '#1565c0' : 'var(--primary)',
          }}
          onClick={() => setOpenGmapsMode((m) => !m)}
          title="Tap map to open location in Google Maps"
        >
          <MapPinned size={18} />
        </button>
        <button
          className="btn btn-outline"
          style={{ padding: 10, boxShadow: '0 2px 6px rgba(0,0,0,0.2)' }}
          onClick={() => setLayersModalOpen(true)}
          title="Map Type & Style"
        >
          <Layers size={18} />
        </button>
        <button
          className="btn btn-outline"
          style={{ padding: 10, boxShadow: '0 2px 6px rgba(0,0,0,0.2)' }}
          onClick={async () => {
            setCacheStats(await getTileCacheStats());
            setOfflineModalOpen(true);
          }}
          title="Save Map Offline & Cache"
        >
          <CloudDownload size={18} />
        </button>
        <button
          className="btn btn-outline"
          style={{ padding: 10, boxShadow: '0 2px 6px rgba(0,0,0,0.2)' }}
          disabled={exportingPdf || !mapInstance}
          onClick={() => setExportModalOpen(true)}
          title="Export Satellite View (PDF / KMZ)"
        >
          <FileDown size={18} />
        </button>
        <button
          className="btn btn-outline"
          style={{ padding: 10, boxShadow: '0 2px 6px rgba(0,0,0,0.2)' }}
          onClick={() => {
            onRequestLocation();
            if (userLocation && mapInstance) {
              mapInstance.setView([userLocation.lat, userLocation.lng], 16);
            }
          }}
          title="Center on current location"
        >
          <Crosshair size={18} />
        </button>
        {targetWaypoint && (
          <button
            className="btn btn-outline"
            style={{
              padding: 10,
              color: '#7b1fa2',
              borderColor: '#7b1fa2',
              boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
            }}
            onClick={() =>
              mapInstance?.setView([targetWaypoint.lat, targetWaypoint.lng], 16)
            }
            title="Go to Target Waypoint"
          >
            <Target size={18} />
          </button>
        )}
      </div>

      {openGmapsMode && (
        <div
          style={{
            position: 'absolute',
            top: 14,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 980,
            background: 'rgba(21,101,192,0.94)',
            color: '#fff',
            padding: '8px 14px',
            borderRadius: 999,
            fontSize: 13,
            fontWeight: 600,
            boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
            whiteSpace: 'nowrap',
          }}
        >
          Tap anywhere to open in Google Maps
        </div>
      )}

      {/* Search Bar */}
      {exportingPdf && (
        <div
          style={{
            position: 'absolute',
            top: 14,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 980,
            background: 'rgba(27,94,32,0.92)',
            color: '#fff',
            padding: '8px 14px',
            borderRadius: 999,
            fontSize: 13,
            fontWeight: 600,
            boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
          }}
        >
          Exporting Satellite PDF...
        </div>
      )}
      {searchOpen && (
        <form
          onSubmit={handleSearch}
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            right: 68,
            zIndex: 960,
            display: 'flex',
            gap: 6,
          }}
        >
          <input
            className="input"
            placeholder="Search address or place..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ background: '#fff', boxShadow: '0 2px 8px rgba(0,0,0,0.2)' }}
            autoFocus
          />
          <button type="submit" className="btn btn-primary">
            Go
          </button>
        </form>
      )}

      {/* Measure Distance & Area Panel */}
      {measureOpen && (
        <div
          style={{
            position: 'absolute',
            bottom: 64,
            left: 12,
            right: 12,
            zIndex: 955,
            background: 'rgba(255,255,255,0.96)',
            borderRadius: 12,
            padding: '10px 12px',
            boxShadow: '0 4px 14px rgba(0,0,0,0.22)',
          }}
        >
          <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
            <button
              className={`btn btn-sm ${measureMode === 'distance' ? 'btn-primary' : 'btn-outline'}`}
              style={{ flex: 1 }}
              onClick={() => setMeasureMode('distance')}
            >
              Distance
            </button>
            <button
              className={`btn btn-sm ${measureMode === 'area' ? 'btn-primary' : 'btn-outline'}`}
              style={{ flex: 1 }}
              onClick={() => setMeasureMode('area')}
            >
              Area
            </button>
          </div>

          <div style={{ fontSize: 13, marginBottom: 8 }}>
            {measureMode === 'distance' ? (
              <div>
                <strong>{(distMeters / 0.3048).toFixed(2)} ft</strong> ({measurePoints.length}{' '}
                pts — drag any point to adjust)
              </div>
            ) : (
              <div>
                <strong>{(areaSqFt / 435.6).toFixed(3)} Decimal</strong> •{' '}
                {Math.round(areaSqFt).toLocaleString()} sq ft
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Perimeter: {(perimMeters / 0.3048).toFixed(1)} ft • Tap to add, drag points to
                  adjust
                </div>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="btn btn-outline btn-sm"
              disabled={measurePoints.length === 0}
              onClick={() => setMeasurePoints((p) => p.slice(0, -1))}
            >
              <Undo2 size={14} /> Undo
            </button>
            <button
              className="btn btn-outline btn-sm"
              disabled={measurePoints.length === 0}
              onClick={() => setMeasurePoints([])}
            >
              <Trash2 size={14} /> Clear
            </button>
            <button
              className="btn btn-outline btn-sm"
              style={{ marginLeft: 'auto' }}
              onClick={() => setMeasureOpen(false)}
            >
              <X size={14} /> Close
            </button>
          </div>
        </div>
      )}

      {/* Bottom Transparency Slider */}
      <div
        style={{
          position: 'absolute',
          bottom: 14,
          left: 14,
          right: 14,
          zIndex: 950,
          background: 'rgba(255,255,255,0.92)',
          borderRadius: 10,
          padding: '8px 14px',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          boxShadow: '0 2px 10px rgba(0,0,0,0.22)',
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>
          Opacity {Math.round(settings.overlayOpacity * 100)}%
        </span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.02}
          value={settings.overlayOpacity}
          onChange={(e) =>
            onUpdateSettings({
              ...settings,
              overlayOpacity: parseFloat(e.target.value),
            })
          }
          style={{ flex: 1, accentColor: 'var(--primary)' }}
        />
      </div>

      {/* Offline Map & Cache Modal */}
      {offlineModalOpen && (
        <div
          className="modal-backdrop"
          onClick={() => !downloadingOffline && setOfflineModalOpen(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>Offline Map &amp; Cache</h3>
              {!downloadingOffline && (
                <button className="icon-btn" onClick={() => setOfflineModalOpen(false)}>
                  <X size={18} />
                </button>
              )}
            </div>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
              Viewed map tiles are automatically cached locally for 30 days. You can also save the
              current map area for offline use.
            </p>
            <div className="card" style={{ background: '#f8faf8', marginBottom: 12 }}>
              <div style={{ fontSize: 13 }}>
                Cached Tiles: <strong>{cacheStats.count}</strong>
              </div>
              <div style={{ fontSize: 13, marginTop: 2 }}>
                Cache Size: <strong>{formatBytes(cacheStats.totalBytes)}</strong>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                Active Layer: <strong>{getTileConfig(settings.mapType, settings.mapStyle).attr}</strong>
              </div>
            </div>

            {activeOverlays.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                <label style={{ fontSize: 13, fontWeight: 600 }}>Download Area:</label>
                <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                  <button
                    className={`btn btn-sm ${offlineScope === 'overlay' ? 'btn-primary' : 'btn-outline'}`}
                    style={{ flex: 1 }}
                    disabled={downloadingOffline}
                    onClick={() => setOfflineScope('overlay')}
                  >
                    Overlay Area Only
                  </button>
                  <button
                    className={`btn btn-sm ${offlineScope === 'viewport' ? 'btn-primary' : 'btn-outline'}`}
                    style={{ flex: 1 }}
                    disabled={downloadingOffline}
                    onClick={() => setOfflineScope('viewport')}
                  >
                    Visible Screen
                  </button>
                </div>
              </div>
            )}

            <label style={{ fontSize: 13, fontWeight: 600 }}>Zoom Detail to Save:</label>
            <select
              className="input"
              style={{ marginTop: 6, marginBottom: 12 }}
              value={zoomDepth}
              disabled={downloadingOffline}
              onChange={(e) => setZoomDepth(parseInt(e.target.value, 10))}
            >
              <option value={1}>Current Zoom + 1 level (Fast)</option>
              <option value={2}>Current Zoom + 2 levels (Recommended)</option>
              <option value={3}>Current Zoom + 3 levels (High Detail)</option>
            </select>

            {offlineProgress && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, marginBottom: 4 }}>
                  Downloading tiles: {offlineProgress.done} / {offlineProgress.total}
                </div>
                <div
                  style={{
                    width: '100%',
                    height: 8,
                    background: '#e0e0e0',
                    borderRadius: 999,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${Math.round(
                        (offlineProgress.done / Math.max(1, offlineProgress.total)) * 100
                      )}%`,
                      height: '100%',
                      background: 'var(--primary)',
                    }}
                  />
                </div>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {!downloadingOffline ? (
                <button
                  className="btn btn-primary"
                  onClick={async () => {
                    if (!mapInstance) return;
                    const cfg = getTileConfig(settings.mapType, settings.mapStyle);
                    const curZ = Math.round(mapInstance.getZoom());
                    const maxZ = Math.min(20, curZ + zoomDepth);

                    // Compute exact bounds: strictly overlay bounds when "Overlay Area Only" is active
                    let dlBounds = mapInstance.getBounds();
                    if (offlineScope === 'overlay' && activeOverlays.length > 0) {
                      const north = Math.max(...activeOverlays.map((o) => o.latLonBox.north));
                      const south = Math.min(...activeOverlays.map((o) => o.latLonBox.south));
                      const east = Math.max(...activeOverlays.map((o) => o.latLonBox.east));
                      const west = Math.min(...activeOverlays.map((o) => o.latLonBox.west));
                      dlBounds = L.latLngBounds([south, west], [north, east]);
                    }

                    const tiles = enumerateTilesInBounds(
                      dlBounds,
                      Math.max(1, curZ),
                      maxZ,
                      1200
                    );
                    cancelOfflineRef.current = false;
                    setDownloadingOffline(true);
                    setOfflineProgress({ done: 0, total: tiles.length });
                    const res = await downloadTilesForOffline(
                      cfg.url,
                      cfg.layerId,
                      tiles,
                      (done, total) => setOfflineProgress({ done, total }),
                      () => cancelOfflineRef.current
                    );
                    await saveOfflineAreaRecord({
                      id: `area_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                      name: previewOverlay
                        ? `${previewOverlay.name} Area`
                        : offlineScope === 'overlay' && activeOverlays.length > 0
                        ? `${activeOverlays[0].name} Area`
                        : `Saved Area (${cfg.attr})`,
                      layerId: cfg.layerId,
                      urlTemplate: cfg.url,
                      bounds: {
                        north: dlBounds.getNorth(),
                        south: dlBounds.getSouth(),
                        east: dlBounds.getEast(),
                        west: dlBounds.getWest(),
                      },
                      minZoom: Math.max(1, curZ),
                      maxZoom: maxZ,
                      tileCount: res.downloaded + res.skipped,
                      savedAt: Date.now(),
                    });
                    setDownloadingOffline(false);
                    setCacheStats(await getTileCacheStats());
                  }}
                >
                  <CloudDownload size={16} /> Save Current Area Offline
                </button>
              ) : (
                <button
                  className="btn btn-danger"
                  onClick={() => {
                    cancelOfflineRef.current = true;
                  }}
                >
                  Cancel Download
                </button>
              )}

              <button
                className="btn btn-outline"
                disabled={downloadingOffline}
                onClick={async () => {
                  if (confirm('Clear all cached offline map tiles?')) {
                    await clearTileCache();
                    setCacheStats(await getTileCacheStats());
                  }
                }}
              >
                <Trash2 size={16} /> Clear Tile Cache
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Export Options Modal (PDF / KMZ + DPI + Quality) */}
      {exportModalOpen && (
        <div
          className="modal-backdrop"
          onClick={() => !exportingPdf && setExportModalOpen(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>Export Satellite View</h3>
              {!exportingPdf && (
                <button className="icon-btn" onClick={() => setExportModalOpen(false)}>
                  <X size={18} />
                </button>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
              <div>
                <label style={{ fontSize: 13, fontWeight: 600 }}>Format</label>
                <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                  <button
                    className={`btn btn-sm ${exportFormat === 'pdf' ? 'btn-primary' : 'btn-outline'}`}
                    style={{ flex: 1 }}
                    onClick={() => setExportFormat('pdf')}
                  >
                    PDF Document
                  </button>
                  <button
                    className={`btn btn-sm ${exportFormat === 'kmz' ? 'btn-primary' : 'btn-outline'}`}
                    style={{ flex: 1 }}
                    onClick={() => setExportFormat('kmz')}
                  >
                    KMZ Overlay
                  </button>
                </div>
              </div>

              <div>
                <label style={{ fontSize: 13, fontWeight: 600 }}>DPI / Resolution</label>
                <select
                  className="input"
                  style={{ marginTop: 6 }}
                  value={exportDpiScale}
                  onChange={(e) => setExportDpiScale(parseInt(e.target.value, 10))}
                >
                  <option value={1}>1x — Standard (~72 DPI)</option>
                  <option value={2}>2x — High (~150 DPI)</option>
                  <option value={3}>3x — Ultra (~225 DPI)</option>
                  <option value={4}>4x — Print (~300 DPI)</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: 13, fontWeight: 600 }}>
                  Quality: {Math.round(exportQuality * 100)}%
                </label>
                <input
                  type="range"
                  min={0.5}
                  max={1}
                  step={0.05}
                  value={exportQuality}
                  onChange={(e) => setExportQuality(parseFloat(e.target.value))}
                  style={{ width: '100%', accentColor: 'var(--primary)', marginTop: 6 }}
                />
              </div>

              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Current Overlay Transparency: <strong>{Math.round(settings.overlayOpacity * 100)}%</strong>
              </div>

              <button
                className="btn btn-primary"
                disabled={exportingPdf || !mapInstance}
                onClick={async () => {
                  if (!mapInstance) return;
                  setExportingPdf(true);
                  try {
                    const title = previewOverlay
                      ? `${previewOverlay.name} (Satellite)`
                      : 'LayerMap Satellite Export';
                    const opts = {
                      dpiScale: exportDpiScale,
                      jpegQuality: exportQuality,
                      opacity: settings.overlayOpacity,
                      title,
                    };
                    const safeName = title.replace(/[^a-zA-Z0-9._-]/g, '_');
                    if (exportFormat === 'pdf') {
                      const pdfBlob = await exportSatelliteMapToPdf(
                        mapInstance,
                        activeOverlays,
                        opts
                      );
                      await shareOrDownloadBlob(pdfBlob, `${safeName}.pdf`, title);
                    } else {
                      const kmzBlob = await exportSatelliteMapToKmz(
                        mapInstance,
                        activeOverlays,
                        opts
                      );
                      await shareOrDownloadBlob(kmzBlob, `${safeName}.kmz`, title);
                    }
                    setExportModalOpen(false);
                  } catch (err: any) {
                    alert(`Export failed: ${err?.message || err}`);
                  } finally {
                    setExportingPdf(false);
                  }
                }}
              >
                {exportingPdf ? 'Exporting...' : `Export ${exportFormat.toUpperCase()}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Map Type & Style Modal */}
      {layersModalOpen && (
        <div className="modal-backdrop" onClick={() => setLayersModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Map Type &amp; Style</h3>
            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>Map Type</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
              {(['road', 'satellite', 'terrain', 'hybrid'] as MapType[]).map((t) => (
                <button
                  key={t}
                  className={`btn ${settings.mapType === t ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => onUpdateSettings({ ...settings, mapType: t })}
                >
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>

            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>
              Road Map Style
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {(
                [
                  ['normal', 'Normal'],
                  ['retro', 'Retro'],
                  ['night', 'Night'],
                  ['grayscale', 'Grayscale'],
                  ['no_pois', 'No POIs'],
                ] as [MapStyle, string][]
              ).map(([s, label]) => (
                <button
                  key={s}
                  className={`btn ${settings.mapStyle === s ? 'btn-primary' : 'btn-outline'}`}
                  onClick={() => onUpdateSettings({ ...settings, mapStyle: s })}
                >
                  {label}
                </button>
              ))}
            </div>

            {settings.targetWaypointId && (
              <button
                className="btn btn-outline"
                style={{ width: '100%', marginTop: 14 }}
                onClick={() => {
                  onUpdateSettings({ ...settings, targetWaypointId: null });
                  setLayersModalOpen(false);
                }}
              >
                Clear Target Waypoint
              </button>
            )}
          </div>
        </div>
      )}

      {/* Selected Waypoint Info Modal */}
      {selectedWpt && (
        <div className="modal-backdrop" onClick={() => setSelectedWpt(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>{selectedWpt.wpt.name}</h3>
              <button className="icon-btn" onClick={() => setSelectedWpt(null)}>
                <X size={18} />
              </button>
            </div>
            {selectedWpt.wpt.description && (
              <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '6px 0' }}>
                {selectedWpt.wpt.description}
              </p>
            )}
            <div style={{ fontSize: 12, marginBottom: 10 }}>
              <div>
                Coords: {selectedWpt.wpt.lat.toFixed(6)}, {selectedWpt.wpt.lng.toFixed(6)}
              </div>
              {userLocation && (
                <div>
                  From Current Location:{' '}
                  <strong>
                    {formatDistance(
                      haversineDistanceMeters(userLocation, selectedWpt.wpt),
                      settings.distanceUnits
                    )}
                  </strong>
                </div>
              )}
              {targetWaypoint && targetWaypoint.id !== selectedWpt.wpt.id && (
                <div>
                  To Target ({targetWaypoint.name}):{' '}
                  <strong>
                    {formatDistance(
                      haversineDistanceMeters(selectedWpt.wpt, targetWaypoint),
                      settings.distanceUnits
                    )}
                  </strong>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                className="btn btn-primary"
                onClick={() => {
                  onUpdateSettings({
                    ...settings,
                    targetWaypointId: selectedWpt.wpt.id,
                  });
                  setSelectedWpt(null);
                }}
              >
                <Target size={16} /> Set as Target Waypoint
              </button>
              <button
                className="btn btn-outline"
                onClick={() => {
                  const { listId, wpt } = selectedWpt;
                  setSelectedWpt(null);
                  setWptModal({
                    mode: 'edit',
                    listId,
                    wptId: wpt.id,
                    lat: wpt.lat,
                    lng: wpt.lng,
                    name: wpt.name,
                    desc: wpt.description,
                  });
                }}
              >
                <Edit2 size={16} /> Edit Waypoint
              </button>
              <a
                className="btn btn-outline"
                href={`https://coord.info/${encodeURIComponent(selectedWpt.wpt.name)}`}
                target="_blank"
                rel="noreferrer"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={16} /> Send to Geocaching App
              </a>
              <a
                className="btn btn-outline"
                href={`https://www.google.com/maps/search/?api=1&query=${selectedWpt.wpt.lat},${selectedWpt.wpt.lng}`}
                target="_blank"
                rel="noreferrer"
                style={{ textDecoration: 'none' }}
              >
                <MapPin size={16} /> Send to Mapping App
              </a>
              <a
                className="btn btn-outline"
                href={`https://www.google.com/maps/dir/?api=1&destination=${selectedWpt.wpt.lat},${selectedWpt.wpt.lng}`}
                target="_blank"
                rel="noreferrer"
                style={{ textDecoration: 'none' }}
              >
                <Navigation size={16} /> Send to Navigation App
              </a>
              <button
                className="btn btn-danger"
                onClick={() => {
                  onDeleteWaypoint(selectedWpt.listId, selectedWpt.wpt.id);
                  setSelectedWpt(null);
                }}
              >
                <Trash2 size={16} /> Delete Waypoint
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Waypoint Modal */}
      {wptModal && (
        <div className="modal-backdrop" onClick={() => setWptModal(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>
              {wptModal.mode === 'create' ? 'New Custom Waypoint' : 'Edit Waypoint'}
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                className="input"
                placeholder="Name"
                value={wptModal.name}
                onChange={(e) => setWptModal({ ...wptModal, name: e.target.value })}
              />
              <input
                className="input"
                placeholder="Description"
                value={wptModal.desc}
                onChange={(e) => setWptModal({ ...wptModal, desc: e.target.value })}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  type="number"
                  step="any"
                  value={wptModal.lat}
                  onChange={(e) =>
                    setWptModal({ ...wptModal, lat: parseFloat(e.target.value) || 0 })
                  }
                />
                <input
                  className="input"
                  type="number"
                  step="any"
                  value={wptModal.lng}
                  onChange={(e) =>
                    setWptModal({ ...wptModal, lng: parseFloat(e.target.value) || 0 })
                  }
                />
              </div>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => handleCopyCoords(wptModal.lat, wptModal.lng)}
              >
                <Copy size={14} />{' '}
                {copiedCoords
                  ? 'Copied!'
                  : `Copy Coordinates (${wptModal.lat.toFixed(6)}, ${wptModal.lng.toFixed(6)})`}
              </button>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button className="btn btn-outline" onClick={() => setWptModal(null)}>
                  Cancel
                </button>
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    if (wptModal.mode === 'create') {
                      onCreateCustomWaypoint(
                        wptModal.lat,
                        wptModal.lng,
                        wptModal.name.trim() || 'Waypoint',
                        wptModal.desc.trim()
                      );
                    } else if (wptModal.listId && wptModal.wptId) {
                      onEditWaypoint(wptModal.listId, {
                        id: wptModal.wptId,
                        name: wptModal.name.trim() || 'Waypoint',
                        description: wptModal.desc.trim(),
                        lat: wptModal.lat,
                        lng: wptModal.lng,
                        createdAt: Date.now(),
                      });
                    }
                    setWptModal(null);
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
