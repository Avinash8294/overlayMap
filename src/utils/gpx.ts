import type { Waypoint, WaypointList } from '../types';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function parseGpxXml(xmlText: string, listNameFallback = 'Imported Waypoints'): WaypointList {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const wptNodes = Array.from(doc.getElementsByTagName('wpt'));

  const nameEl = doc.querySelector('metadata > name');
  const listName = nameEl?.textContent?.trim() || listNameFallback;

  const waypoints: Waypoint[] = [];
  const now = Date.now();

  wptNodes.forEach((node, idx) => {
    const lat = parseFloat(node.getAttribute('lat') || '');
    const lng = parseFloat(node.getAttribute('lon') || '');
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const name = node.getElementsByTagName('name')[0]?.textContent?.trim() || `Waypoint ${idx + 1}`;
    const desc =
      node.getElementsByTagName('desc')[0]?.textContent?.trim() ||
      node.getElementsByTagName('cmt')[0]?.textContent?.trim() ||
      '';

    waypoints.push({
      id: `wpt_${now}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      name,
      description: desc,
      lat,
      lng,
      createdAt: now + idx,
    });
  });

  return {
    id: `wptlist_${now}_${Math.random().toString(36).slice(2, 7)}`,
    name: listName,
    isCustom: false,
    visible: true,
    waypoints,
    createdAt: now,
    updatedAt: now,
  };
}

export function serializeWaypointListToGpx(list: WaypointList): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="LayerMap">',
    '  <metadata>',
    `    <name>${escapeXml(list.name)}</name>`,
    '  </metadata>',
  ];

  for (const w of list.waypoints) {
    lines.push(`  <wpt lat="${w.lat.toFixed(6)}" lon="${w.lng.toFixed(6)}">`);
    lines.push(`    <name>${escapeXml(w.name)}</name>`);
    if (w.description) {
      lines.push(`    <desc>${escapeXml(w.description)}</desc>`);
    }
    lines.push('  </wpt>');
  }

  lines.push('</gpx>');
  return lines.join('\n');
}
