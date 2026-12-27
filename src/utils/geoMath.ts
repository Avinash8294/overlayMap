import type { GeoPoint, ImagePoint, LatLonBox, TiePoint, DistanceUnits } from '../types';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EARTH_RADIUS_M = 6371000;

/**
 * Computes KML-compatible LatLonBox (north, south, east, west, rotation)
 * from image dimensions and two image-to-geo tie points.
 * Uses local cos(lat_avg)-scaled equirectangular similarity transform
 * matching Map Over Pro's tie-point solver.
 */
export function computeLatLonBoxFromTiePoints(
  imgWidth: number,
  imgHeight: number,
  tie1: TiePoint,
  tie2: TiePoint
): LatLonBox {
  const x1 = tie1.image.x;
  const y1 = tie1.image.y;
  const x2 = tie2.image.x;
  const y2 = tie2.image.y;

  const dxImg = x2 - x1;
  const dyImg = -(y2 - y1); // image Y is top-down; flip to math Y-up

  const lat1 = tie1.geo.lat;
  const lng1 = tie1.geo.lng;
  const lat2 = tie2.geo.lat;
  const lng2 = tie2.geo.lng;

  const latAvgRad = ((lat1 + lat2) / 2) * DEG_TO_RAD;
  const cosLat = Math.max(0.01, Math.cos(latAvgRad));

  const dLat = lat2 - lat1;
  const dLngScaled = (lng2 - lng1) * cosLat;

  const imgDist = Math.hypot(dxImg, dyImg);
  const geoDist = Math.hypot(dLngScaled, dLat);

  if (imgDist < 1e-6 || geoDist < 1e-10) {
    const halfSpan = 0.005;
    return {
      north: lat1 + halfSpan,
      south: lat1 - halfSpan,
      east: lng1 + halfSpan / cosLat,
      west: lng1 - halfSpan / cosLat,
      rotation: 0,
    };
  }

  const scale = geoDist / imgDist; // degrees-lat per pixel
  const imgAngle = Math.atan2(dyImg, dxImg);
  const geoAngle = Math.atan2(dLat, dLngScaled);
  const rotRad = geoAngle - imgAngle;

  // Normalize rotation to (-180, 180]
  let rotDeg = rotRad * RAD_TO_DEG;
  while (rotDeg <= -180) rotDeg += 360;
  while (rotDeg > 180) rotDeg -= 360;

  // Map image center (W/2, H/2) to geo coordinates
  const cxImg = imgWidth / 2;
  const cyImg = imgHeight / 2;
  const vx = cxImg - x1;
  const vy = -(cyImg - y1);

  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);

  const dEastScaled = scale * (vx * cosR - vy * sinR);
  const dNorth = scale * (vx * sinR + vy * cosR);

  const centerLat = lat1 + dNorth;
  const centerLng = lng1 + dEastScaled / cosLat;

  // Unrotated box spans full image width & height around center
  const halfH_deg = (imgHeight / 2) * scale;
  const halfW_deg = ((imgWidth / 2) * scale) / cosLat;

  return {
    north: centerLat + halfH_deg,
    south: centerLat - halfH_deg,
    east: centerLng + halfW_deg,
    west: centerLng - halfW_deg,
    rotation: Number(rotDeg.toFixed(6)),
  };
}

/**
 * Given a KML LatLonBox (north, south, east, west, rotation),
 * returns the 4 rotated corner coordinates [topLeft, topRight, bottomLeft, bottomRight]
 * for rendering on a map (Leaflet / Canvas).
 */
export function computeRotatedCorners(box: LatLonBox): {
  topLeft: GeoPoint;
  topRight: GeoPoint;
  bottomLeft: GeoPoint;
  bottomRight: GeoPoint;
} {
  const centerLat = (box.north + box.south) / 2;
  const centerLng = (box.east + box.west) / 2;
  const cosLat = Math.max(0.01, Math.cos(centerLat * DEG_TO_RAD));

  const halfH = (box.north - box.south) / 2;
  const halfW_scaled = ((box.east - box.west) / 2) * cosLat;

  const rotRad = box.rotation * DEG_TO_RAD;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);

  const rotateOffset = (dxScaled: number, dy: number): GeoPoint => {
    const rx = dxScaled * cosR - dy * sinR;
    const ry = dxScaled * sinR + dy * cosR;
    return {
      lat: centerLat + ry,
      lng: centerLng + rx / cosLat,
    };
  };

  return {
    topLeft: rotateOffset(-halfW_scaled, halfH),
    topRight: rotateOffset(halfW_scaled, halfH),
    bottomLeft: rotateOffset(-halfW_scaled, -halfH),
    bottomRight: rotateOffset(halfW_scaled, -halfH),
  };
}

export function haversineDistanceMeters(a: GeoPoint, b: GeoPoint): number {
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLng = (b.lng - a.lng) * DEG_TO_RAD;
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;

  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function initialBearingDegrees(from: GeoPoint, to: GeoPoint): number {
  const lat1 = from.lat * DEG_TO_RAD;
  const lat2 = to.lat * DEG_TO_RAD;
  const dLng = (to.lng - from.lng) * DEG_TO_RAD;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (Math.atan2(y, x) * RAD_TO_DEG + 360) % 360;
}

export function formatDistance(meters: number, units: DistanceUnits): string {
  if (!Number.isFinite(meters)) return '—';
  if (units === 'imperial') {
    const feet = meters * 3.28084;
    if (feet < 1000) return `${Math.round(feet)} ft`;
    const miles = meters / 1609.344;
    return `${miles.toFixed(miles < 10 ? 2 : 1)} mi`;
  }
  if (meters < 1000) return `${Math.round(meters)} m`;
  const km = meters / 1000;
  return `${km.toFixed(km < 10 ? 2 : 1)} km`;
}

export function formatLatLng(lat: number, lng: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(6)}° ${latDir}, ${Math.abs(lng).toFixed(6)}° ${lngDir}`;
}

export function formatImagePoint(pt: ImagePoint | null): string {
  if (!pt) return 'Not set';
  return `${Math.round(pt.x)}, ${Math.round(pt.y)} px`;
}

/**
 * Converts an image pixel coordinate (x, y) on an overlay into (lat, lng)
 * using the overlay's KML LatLonBox and rotation.
 */
export function imagePointToGeoLatLng(
  box: LatLonBox,
  imgWidth: number,
  imgHeight: number,
  imgX: number,
  imgY: number
): GeoPoint {
  const centerLat = (box.north + box.south) / 2;
  const centerLng = (box.east + box.west) / 2;
  const cosLat = Math.max(0.01, Math.cos(centerLat * DEG_TO_RAD));

  const halfH = (box.north - box.south) / 2;
  const halfW_scaled = ((box.east - box.west) / 2) * cosLat;

  const nx = imgWidth > 0 ? (imgX / imgWidth - 0.5) * 2 : 0; // -1..+1 left..right
  const ny = imgHeight > 0 ? (0.5 - imgY / imgHeight) * 2 : 0; // -1..+1 bottom..top

  const dxScaled = nx * halfW_scaled;
  const dy = ny * halfH;

  const rotRad = box.rotation * DEG_TO_RAD;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);

  const rx = dxScaled * cosR - dy * sinR;
  const ry = dxScaled * sinR + dy * cosR;

  return {
    lat: centerLat + ry,
    lng: centerLng + rx / cosLat,
  };
}
