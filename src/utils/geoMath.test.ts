import { describe, expect, it } from 'vitest';
import {
  computeLatLonBoxFromTiePoints,
  computeRotatedCorners,
  haversineDistanceMeters,
  initialBearingDegrees,
} from './geoMath';

describe('geoMath tie-point solver', () => {
  it('matches sample_overlay.kmz LatLonBox from Rocky_Narrows.PNG tiepoints', () => {
    // From Map Over Pro sample_overlay.kmz:
    // Image: 1075 x 844
    // TiePoint 1: (347, 68) -> (-71.353984, 42.226030)
    // TiePoint 2: (582, 680) -> (-71.34827, 42.21485)
    // Expected LatLonBox:
    // north=42.227253, south=42.211863, east=-71.336101, west=-71.36257, rotation=-0.274671
    const box = computeLatLonBoxFromTiePoints(
      1075,
      844,
      { image: { x: 347, y: 68 }, geo: { lat: 42.22603, lng: -71.353984 } },
      { image: { x: 582, y: 680 }, geo: { lat: 42.21485, lng: -71.34827 } }
    );

    expect(box.rotation).toBeCloseTo(-0.274671, 2);
    expect(box.north).toBeCloseTo(42.227253, 3);
    expect(box.south).toBeCloseTo(42.211863, 3);
    expect(box.east).toBeCloseTo(-71.336101, 3);
    expect(box.west).toBeCloseTo(-71.36257, 3);

    const corners = computeRotatedCorners(box);
    expect(corners.topLeft.lat).toBeGreaterThan(corners.bottomLeft.lat);
    expect(corners.topRight.lng).toBeGreaterThan(corners.topLeft.lng);
  });

  it('computes accurate haversine distance and bearing', () => {
    const a = { lat: 42.216203, lng: -71.345893 };
    const b = { lat: 42.225958, lng: -71.353967 };
    const dist = haversineDistanceMeters(a, b);
    expect(dist).toBeGreaterThan(1200);
    expect(dist).toBeLessThan(1400);

    const bearing = initialBearingDegrees(a, b);
    expect(bearing).toBeGreaterThan(320);
    expect(bearing).toBeLessThan(340);
  });
});
