import JSZip from 'jszip';
import type { LatLonBox, OverlayWithBlob, TiePoint } from '../types';
import { getImageDimensions } from './imageEngine';

function getTagText(parent: Element, localName: string): string {
  const byTag = parent.getElementsByTagName(localName);
  if (byTag.length > 0 && byTag[0].textContent != null) {
    return byTag[0].textContent.trim();
  }
  const byNs = parent.getElementsByTagNameNS('*', localName);
  if (byNs.length > 0 && byNs[0].textContent != null) {
    return byNs[0].textContent.trim();
  }
  return '';
}

function guessMimeFromName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  return 'image/png';
}

export async function parseKmzFile(blob: Blob, fallbackName = 'Imported Overlay'): Promise<OverlayWithBlob> {
  const zip = await JSZip.loadAsync(blob);
  const kmlEntry =
    zip.file('doc.kml') ||
    Object.values(zip.files).find((f) => !f.dir && f.name.toLowerCase().endsWith('.kml'));

  if (!kmlEntry) {
    throw new Error('Invalid KMZ file: missing doc.kml');
  }

  const kmlText = await kmlEntry.async('text');
  const parser = new DOMParser();
  const doc = parser.parseFromString(kmlText, 'application/xml');
  const groundOverlay = doc.getElementsByTagName('GroundOverlay')[0];
  if (!groundOverlay) {
    throw new Error('Invalid KML: missing GroundOverlay element');
  }

  const name = getTagText(groundOverlay, 'name') || fallbackName;
  const description = getTagText(groundOverlay, 'description') || '';
  const href = getTagText(groundOverlay, 'href');
  if (!href) {
    throw new Error('Invalid KML: missing Icon/href');
  }

  const normalizedHref = href.replace(/^\.\//, '');
  const imgEntry =
    zip.file(normalizedHref) ||
    Object.values(zip.files).find(
      (f) => !f.dir && f.name.toLowerCase().endsWith(normalizedHref.toLowerCase())
    );

  if (!imgEntry) {
    throw new Error(`Invalid KMZ: image "${href}" not found in archive`);
  }

  const rawArrayBuf = await imgEntry.async('arraybuffer');
  const mime = guessMimeFromName(imgEntry.name);
  const imageBlob = new Blob([rawArrayBuf], { type: mime });
  const dims = await getImageDimensions(imageBlob);

  const boxEl = groundOverlay.getElementsByTagName('LatLonBox')[0];
  const latLonBox: LatLonBox = {
    north: parseFloat(boxEl ? getTagText(boxEl, 'north') : '0') || 0,
    south: parseFloat(boxEl ? getTagText(boxEl, 'south') : '0') || 0,
    east: parseFloat(boxEl ? getTagText(boxEl, 'east') : '0') || 0,
    west: parseFloat(boxEl ? getTagText(boxEl, 'west') : '0') || 0,
    rotation: parseFloat(boxEl ? getTagText(boxEl, 'rotation') : '0') || 0,
  };

  // Parse tiepoints if present (urn:tiepoints)
  const tieEls = Array.from(groundOverlay.getElementsByTagNameNS('*', 'tiepoint'));
  const parsedTies: TiePoint[] = [];
  for (const el of tieEls.slice(0, 2)) {
    const imgStr = getTagText(el, 'image');
    const geoStr = getTagText(el, 'geo');
    const [ix, iy] = imgStr.split(',').map((s) => parseFloat(s.trim()));
    const [glng, glat] = geoStr.split(',').map((s) => parseFloat(s.trim()));
    if ([ix, iy, glng, glat].every(Number.isFinite)) {
      parsedTies.push({
        image: { x: ix, y: iy },
        geo: { lat: glat, lng: glng },
      });
    }
  }

  const fallbackTies: [TiePoint, TiePoint] =
    parsedTies.length === 2
      ? [parsedTies[0], parsedTies[1]]
      : [
          {
            image: { x: 0, y: 0 },
            geo: { lat: latLonBox.north, lng: latLonBox.west },
          },
          {
            image: { x: dims.width, y: dims.height },
            geo: { lat: latLonBox.south, lng: latLonBox.east },
          },
        ];

  const now = Date.now();
  const baseName = imgEntry.name.split('/').pop() || 'overlay.png';

  return {
    id: `ov_${now}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    description,
    imageName: baseName,
    imageMime: mime,
    imageWidth: dims.width,
    imageHeight: dims.height,
    imageSizeBytes: imageBlob.size,
    visible: true,
    latLonBox,
    tiePoints: fallbackTies,
    imageBlob,
    createdAt: now,
    updatedAt: now,
  };
}

export function buildKmlString(overlay: OverlayWithBlob): string {
  const { latLonBox: b, tiePoints: [t1, t2] } = overlay;
  const safeImgName = overlay.imageName.replace(/[^a-zA-Z0-9._-]/g, '_');

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2">
   <GroundOverlay>
      <name><![CDATA[${overlay.name}]]></name>
      <description><![CDATA[${overlay.description || 'Created by LayerMap'}]]></description>
      <Icon>
         <href>images/${safeImgName}</href>
      </Icon>
      <LatLonBox>
         <north>${b.north}</north>
         <south>${b.south}</south>
         <east>${b.east}</east>
         <west>${b.west}</west>
         <rotation>${b.rotation}</rotation>
      </LatLonBox>
      <ExtendedData class="java.util.ArrayList" xmlns:tie="urn:tiepoints">
         <tie:tiepoint>
            <tie:image>${Math.round(t1.image.x)},${Math.round(t1.image.y)}</tie:image>
            <tie:geo>${t1.geo.lng.toFixed(6)},${t1.geo.lat.toFixed(6)}</tie:geo>
         </tie:tiepoint>
         <tie:tiepoint>
            <tie:image>${Math.round(t2.image.x)},${Math.round(t2.image.y)}</tie:image>
            <tie:geo>${t2.geo.lng.toFixed(6)},${t2.geo.lat.toFixed(6)}</tie:geo>
         </tie:tiepoint>
      </ExtendedData>
   </GroundOverlay>
</kml>`;
}

export async function exportOverlayToKmz(overlay: OverlayWithBlob): Promise<Blob> {
  const zip = new JSZip();
  const safeImgName = overlay.imageName.replace(/[^a-zA-Z0-9._-]/g, '_');
  zip.file('doc.kml', buildKmlString(overlay));
  zip.file(`images/${safeImgName}`, overlay.imageBlob);
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}
