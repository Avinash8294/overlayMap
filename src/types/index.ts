export interface ImagePoint {
  x: number;
  y: number;
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface TiePoint {
  image: ImagePoint;
  geo: GeoPoint;
}

export interface LatLonBox {
  north: number;
  south: number;
  east: number;
  west: number;
  rotation: number; // degrees, counter-clockwise around box center (KML spec)
}

export interface OverlayItem {
  id: string;
  name: string;
  description?: string;
  imageName: string;
  imageMime: string;
  imageWidth: number;
  imageHeight: number;
  imageSizeBytes: number;
  visible: boolean;
  latLonBox: LatLonBox;
  tiePoints: [TiePoint, TiePoint];
  createdAt: number;
  updatedAt: number;
}

export interface OverlayWithBlob extends OverlayItem {
  imageBlob: Blob;
}

export interface Waypoint {
  id: string;
  name: string;
  description: string;
  lat: number;
  lng: number;
  createdAt: number;
}

export interface WaypointList {
  id: string;
  name: string;
  isCustom: boolean; // true for "My Waypoints" (blue markers), false for imported GPX (red markers)
  visible: boolean;
  waypoints: Waypoint[];
  createdAt: number;
  updatedAt: number;
}

export type DistanceUnits = 'metric' | 'imperial';

/**
 * 'unlimited' removes all image size restrictions to support arbitrarily large images/PDFs.
 * Numeric strings represent optional megapixel caps if the user wants to conserve RAM.
 */
export type ImageSizeLimit = 'unlimited' | '64' | '32' | '16' | '8' | '4';

export type MapType = 'road' | 'satellite' | 'terrain' | 'hybrid';
export type MapStyle = 'normal' | 'retro' | 'night' | 'grayscale' | 'no_pois';

export interface AppSettings {
  disableScreenTimeout: boolean;
  distanceUnits: DistanceUnits;
  importImageSize: ImageSizeLimit;
  overlayImageSize: ImageSizeLimit;
  mapType: MapType;
  mapStyle: MapStyle;
  overlayOpacity: number; // 0 to 1
  targetWaypointId: string | null;
}

export type ScreenName =
  | 'home'
  | 'map'
  | 'overlays'
  | 'create_overlay'
  | 'edit_overlay'
  | 'preview_overlay'
  | 'point_image'
  | 'point_map'
  | 'crop_image'
  | 'preview_pdf'
  | 'waypoints'
  | 'waypoint_list_detail'
  | 'compass'
  | 'settings'
  | 'backup'
  | 'offline_tiles';

export interface OverlayWizardDraft {
  mode: 'create' | 'edit';
  overlayId?: string;
  name: string;
  imageName: string;
  imageMime: string;
  imageWidth: number;
  imageHeight: number;
  imageBlob: Blob | null;
  tiePointA: { image: ImagePoint | null; geo: GeoPoint | null };
  tiePointB: { image: ImagePoint | null; geo: GeoPoint | null };
  activeSlot: 'A' | 'B';
  step: number; // 1..6 for create wizard
}
