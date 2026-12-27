import { useEffect, useState } from 'react';
import { Navigation, Target } from 'lucide-react';
import type { DistanceUnits, GeoPoint, Waypoint } from '../types';
import {
  formatDistance,
  formatLatLng,
  haversineDistanceMeters,
  initialBearingDegrees,
} from '../utils/geoMath';

interface CompassScreenProps {
  userLocation: GeoPoint | null;
  targetWaypoint: Waypoint | null;
  distanceUnits: DistanceUnits;
  onRequestLocation: () => void;
}

export function CompassScreen({
  userLocation,
  targetWaypoint,
  distanceUnits,
  onRequestLocation,
}: CompassScreenProps) {
  const [heading, setHeading] = useState<number>(0);
  const [sensorAvailable, setSensorAvailable] = useState<boolean>(true);

  useEffect(() => {
    onRequestLocation();
    const handler = (e: DeviceOrientationEvent) => {
      const anyEvt = e as DeviceOrientationEvent & { webkitCompassHeading?: number };
      if (typeof anyEvt.webkitCompassHeading === 'number') {
        setHeading(anyEvt.webkitCompassHeading);
      } else if (typeof e.alpha === 'number') {
        setHeading((360 - e.alpha) % 360);
      }
    };

    if (typeof window !== 'undefined' && 'DeviceOrientationEvent' in window) {
      window.addEventListener('deviceorientationabsolute', handler as EventListener, true);
      window.addEventListener('deviceorientation', handler, true);
    } else {
      setSensorAvailable(false);
    }

    return () => {
      window.removeEventListener('deviceorientationabsolute', handler as EventListener, true);
      window.removeEventListener('deviceorientation', handler, true);
    };
  }, []);

  const bearingToTarget =
    userLocation && targetWaypoint
      ? initialBearingDegrees(userLocation, targetWaypoint)
      : null;

  const distanceToTarget =
    userLocation && targetWaypoint
      ? haversineDistanceMeters(userLocation, targetWaypoint)
      : null;

  return (
    <div className="screen-body" style={{ background: '#0e1710', color: '#fff' }}>
      <div className="container" style={{ textAlign: 'center' }}>
        <div
          style={{
            position: 'relative',
            width: 260,
            height: 260,
            margin: '16px auto',
          }}
        >
          <svg
            width="260"
            height="260"
            viewBox="0 0 260 260"
            style={{
              transform: `rotate(${-heading}deg)`,
              transition: 'transform 120ms linear',
            }}
          >
            <circle
              cx="130"
              cy="130"
              r="118"
              fill="#162419"
              stroke="#4c8c4a"
              strokeWidth="4"
            />
            <text x="130" y="34" textAnchor="middle" fill="#ff5252" fontSize="18" fontWeight="bold">
              N
            </text>
            <text x="232" y="136" textAnchor="middle" fill="#cfd8dc" fontSize="16" fontWeight="bold">
              E
            </text>
            <text x="130" y="236" textAnchor="middle" fill="#cfd8dc" fontSize="16" fontWeight="bold">
              S
            </text>
            <text x="28" y="136" textAnchor="middle" fill="#cfd8dc" fontSize="16" fontWeight="bold">
              W
            </text>
            {/* True North small white arrow */}
            <polygon points="130,44 123,66 137,66" fill="#ffffff" />
            {/* Target Waypoint green pointer arrow */}
            {bearingToTarget !== null && (
              <g transform={`rotate(${bearingToTarget} 130 130)`}>
                <polygon points="130,40 118,125 130,112 142,125" fill="#4caf50" />
              </g>
            )}
          </svg>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
            }}
          >
            <div
              style={{
                background: 'rgba(0,0,0,0.65)',
                padding: '6px 12px',
                borderRadius: 999,
                fontSize: 18,
                fontWeight: 700,
              }}
            >
              {Math.round(heading)}°
            </div>
          </div>
        </div>

        <div
          className="card"
          style={{ background: '#162419', borderColor: '#2e4a32', color: '#fff', textAlign: 'left' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
            <Navigation size={16} /> Current Location
          </div>
          <div style={{ fontSize: 13, marginTop: 4, color: '#cfd8dc' }}>
            {userLocation
              ? formatLatLng(userLocation.lat, userLocation.lng)
              : 'Waiting for GPS fix...'}
          </div>
        </div>

        <div
          className="card"
          style={{ background: '#162419', borderColor: '#2e4a32', color: '#fff', textAlign: 'left' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
            <Target size={16} color="#4caf50" /> Target Waypoint
          </div>
          {targetWaypoint ? (
            <div style={{ marginTop: 6 }}>
              <div style={{ fontSize: 16, fontWeight: 700 }}>{targetWaypoint.name}</div>
              {targetWaypoint.description && (
                <div style={{ fontSize: 12, color: '#b0bec5' }}>
                  {targetWaypoint.description}
                </div>
              )}
              <div style={{ display: 'flex', gap: 18, marginTop: 8, fontSize: 14 }}>
                <div>
                  Bearing:{' '}
                  <strong>
                    {bearingToTarget !== null ? `${Math.round(bearingToTarget)}°` : '—'}
                  </strong>
                </div>
                <div>
                  Distance:{' '}
                  <strong>
                    {distanceToTarget !== null
                      ? formatDistance(distanceToTarget, distanceUnits)
                      : '—'}
                  </strong>
                </div>
              </div>
            </div>
          ) : (
            <div style={{ fontSize: 13, color: '#b0bec5', marginTop: 4 }}>
              No target waypoint selected. Tap a waypoint in Waypoints or on the Map to set it as target.
            </div>
          )}
        </div>

        <div style={{ fontSize: 12, color: '#90a4ae', marginTop: 10 }}>
          {sensorAvailable
            ? 'Tip: Move your device in a figure-eight path to calibrate compass sensors if needed.'
            : 'Device orientation sensor unavailable in this browser.'}
        </div>
      </div>
    </div>
  );
}
