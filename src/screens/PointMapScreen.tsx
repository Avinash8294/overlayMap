import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Geolocation } from '@capacitor/geolocation';
import { Capacitor } from '@capacitor/core';
import { Check, Crosshair, Layers, Search, ZoomIn, ZoomOut } from 'lucide-react';
import type { GeoPoint, MapType } from '../types';
import { CachedTileLayer } from '../utils/tileCache';

interface PointMapScreenProps {
  slot: 'A' | 'B';
  initialPoint: GeoPoint | null;
  otherPoint: GeoPoint | null;
  onConfirm: (pt: GeoPoint) => void;
  onCancel: () => void;
}

const TILE_URLS: Record<MapType, string> = {
  road: 'https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
  satellite: 'https://mt{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
  terrain: 'https://mt{s}.google.com/vt/lyrs=p&x={x}&y={y}&z={z}',
  hybrid: 'https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
};

export function PointMapScreen({
  slot,
  initialPoint,
  otherPoint,
  onConfirm,
  onCancel,
}: PointMapScreenProps) {
  const mapDivRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const userMarkerRef = useRef<L.CircleMarker | null>(null);
  const searchMarkerRef = useRef<L.CircleMarker | null>(null);

  const [mapType, setMapType] = useState<MapType>('road');
  const [center, setCenter] = useState<GeoPoint>(
    initialPoint || otherPoint || { lat: 42.22, lng: -71.35 }
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    const container = mapDivRef.current;
    if (!container) return;

    const start = initialPoint || otherPoint || { lat: 42.22, lng: -71.35 };
    const map = L.map(container, {
      center: [start.lat, start.lng],
      zoom: initialPoint || otherPoint ? 15 : 13,
      zoomControl: false,
    });
    const tile = new CachedTileLayer(TILE_URLS.road, 'google_road', {
      maxZoom: 21,
      subdomains: ['0', '1', '2', '3'],
    }).addTo(map);
    tileRef.current = tile;
    mapRef.current = map;

    if (otherPoint) {
      L.circleMarker([otherPoint.lat, otherPoint.lng], {
        radius: 8,
        color: '#fff',
        weight: 2,
        fillColor: slot === 'A' ? '#1976d2' : '#d32f2f',
        fillOpacity: 1,
      })
        .bindTooltip(`Point ${slot === 'A' ? 'B' : 'A'}`, { permanent: true })
        .addTo(map);
    }

    const syncCenter = () => {
      const c = map.getCenter();
      setCenter({ lat: c.lat, lng: c.lng });
    };
    map.on('move moveend zoomend resize', syncCenter);

    // Keep Leaflet center perfectly aligned with CSS crosshair when keyboard opens/closes
    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
        syncCenter();
      });
      ro.observe(container);
    }

    return () => {
      ro?.disconnect();
      map.remove();
      mapRef.current = null;
      userMarkerRef.current = null;
      searchMarkerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileRef.current) {
      map.removeLayer(tileRef.current);
    }
    tileRef.current = new CachedTileLayer(TILE_URLS[mapType], `google_${mapType}`, {
      maxZoom: 21,
      subdomains: ['0', '1', '2', '3'],
    }).addTo(map);
  }, [mapType]);

  const handleGoToCurrentLocation = async () => {
    const map = mapRef.current;
    if (!map) return;
    setLocating(true);
    try {
      let lat: number;
      let lng: number;
      if (Capacitor.isNativePlatform()) {
        const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      } else if ('geolocation' in navigator) {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
          })
        );
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      } else {
        alert('Geolocation is not supported on this device.');
        return;
      }

      if (userMarkerRef.current) {
        userMarkerRef.current.setLatLng([lat, lng]);
      } else {
        userMarkerRef.current = L.circleMarker([lat, lng], {
          radius: 8,
          color: '#fff',
          weight: 2.5,
          fillColor: '#1976d2',
          fillOpacity: 1,
        }).addTo(map);
      }
      map.invalidateSize({ animate: false });
      map.setView([lat, lng], Math.max(map.getZoom(), 17), { animate: false });
      setCenter({ lat, lng });
    } catch {
      alert('Unable to get current GPS location. Please enable location permission.');
    } finally {
      setLocating(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const map = mapRef.current;
    if (!searchQuery.trim() || !map) return;
    searchInputRef.current?.blur();
    setSearching(true);
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
          searchQuery.trim()
        )}`
      );
      const data = await resp.json();
      if (Array.isArray(data) && data.length > 0) {
        const lat = parseFloat(data[0].lat);
        const lon = parseFloat(data[0].lon);

        // Wait a tick for mobile keyboard collapse, then invalidate & snap dead-center
        setTimeout(() => {
          const m = mapRef.current;
          if (!m) return;
          m.invalidateSize({ animate: false });
          m.setView([lat, lon], 16, { animate: false });
          setCenter({ lat, lng: lon });
          if (searchMarkerRef.current) {
            searchMarkerRef.current.setLatLng([lat, lon]);
          } else {
            searchMarkerRef.current = L.circleMarker([lat, lon], {
              radius: 7,
              color: '#fff',
              weight: 2,
              fillColor: '#e65100',
              fillOpacity: 0.9,
            }).addTo(m);
          }
        }, 120);
      } else {
        alert('Location not found.');
      }
    } catch {
      alert('Search failed. Check your internet connection.');
    } finally {
      setSearching(false);
    }
  };

  const handleConfirm = () => {
    const map = mapRef.current;
    if (map) {
      map.invalidateSize({ animate: false });
      const c = map.getCenter();
      onConfirm({ lat: c.lat, lng: c.lng });
    } else {
      onConfirm(center);
    }
  };

  return (
    <div className="screen-body-full">
      <div ref={mapDivRef} style={{ width: '100%', height: '100%' }} />

      {/* Search Bar */}
      <form
        onSubmit={handleSearch}
        style={{
          position: 'absolute',
          top: 10,
          left: 10,
          right: 10,
          zIndex: 950,
          display: 'flex',
          gap: 6,
        }}
      >
        <input
          ref={searchInputRef}
          className="input"
          placeholder={`Search place for Map Point ${slot}...`}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{ background: '#fff', boxShadow: '0 2px 8px rgba(0,0,0,0.2)' }}
        />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={searching}
          aria-label="Search"
        >
          <Search size={18} />
        </button>
        <button
          type="button"
          className="btn btn-outline"
          onClick={() =>
            setMapType((prev) =>
              prev === 'road' ? 'satellite' : prev === 'satellite' ? 'terrain' : 'road'
            )
          }
          title="Switch map type"
        >
          <Layers size={18} />
        </button>
      </form>

      {/* Zoom +/- and Current Location buttons */}
      <div
        style={{
          position: 'absolute',
          right: 14,
          bottom: 86,
          zIndex: 950,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => mapRef.current?.zoomIn()}
          title="Zoom in"
          aria-label="Zoom in"
          style={{
            padding: 12,
            background: '#fff',
            boxShadow: '0 2px 10px rgba(0,0,0,0.22)',
          }}
        >
          <ZoomIn size={20} />
        </button>
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => mapRef.current?.zoomOut()}
          title="Zoom out"
          aria-label="Zoom out"
          style={{
            padding: 12,
            background: '#fff',
            boxShadow: '0 2px 10px rgba(0,0,0,0.22)',
          }}
        >
          <ZoomOut size={20} />
        </button>
        <button
          type="button"
          className="btn btn-outline"
          onClick={handleGoToCurrentLocation}
          disabled={locating}
          title="Go to current location"
          aria-label="Go to current location"
          style={{
            padding: 12,
            background: '#fff',
            boxShadow: '0 2px 10px rgba(0,0,0,0.22)',
          }}
        >
          <Crosshair size={20} />
        </button>
      </div>

      {/* Center Crosshair — anchored strictly to map container center */}
      <div className="crosshair-overlay">
        <svg width="56" height="56" viewBox="0 0 56 56">
          <circle cx="28" cy="28" r="18" fill="none" stroke="#d32f2f" strokeWidth="2.5" />
          <line x1="28" y1="2" x2="28" y2="20" stroke="#d32f2f" strokeWidth="2.5" />
          <line x1="28" y1="36" x2="28" y2="54" stroke="#d32f2f" strokeWidth="2.5" />
          <line x1="2" y1="28" x2="20" y2="28" stroke="#d32f2f" strokeWidth="2.5" />
          <line x1="36" y1="28" x2="54" y2="28" stroke="#d32f2f" strokeWidth="2.5" />
          <circle cx="28" cy="28" r="2.5" fill="#1b5e20" />
        </svg>
      </div>

      {/* Bottom coords & confirm */}
      <div
        style={{
          position: 'absolute',
          bottom: 16,
          left: 16,
          right: 16,
          zIndex: 950,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          background: 'rgba(255,255,255,0.94)',
          padding: '10px 12px',
          borderRadius: 10,
          boxShadow: '0 2px 10px rgba(0,0,0,0.2)',
        }}
      >
        <div style={{ fontSize: 12 }}>
          <strong>Map Point {slot}</strong>
          <div>
            {center.lat.toFixed(6)}, {center.lng.toFixed(6)}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-outline" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={handleConfirm}>
            <Check size={18} /> Set Point {slot}
          </button>
        </div>
      </div>
    </div>
  );
}
