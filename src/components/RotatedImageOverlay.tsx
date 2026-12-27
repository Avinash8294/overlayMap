import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { OverlayWithBlob } from '../types';
import { computeRotatedCorners } from '../utils/geoMath';

interface Props {
  map: L.Map | null;
  overlay: OverlayWithBlob;
  opacity: number;
}

/**
 * Custom Leaflet layer rendering a georeferenced, rotated full-resolution image overlay.
 * Uses rAF throttling and GPU layer promotion for smooth zooming and panning.
 */
export function RotatedImageOverlay({ map, overlay, opacity }: Props) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!map) return;

    const objectUrl = URL.createObjectURL(overlay.imageBlob);
    urlRef.current = objectUrl;

    const img = document.createElement('img');
    img.src = objectUrl;
    img.alt = overlay.name;
    img.decoding = 'async';
    img.style.position = 'absolute';
    img.style.top = '0';
    img.style.left = '0';
    img.style.transformOrigin = 'center center';
    img.style.pointerEvents = 'none';
    img.style.maxWidth = 'none';
    img.style.maxHeight = 'none';
    img.style.willChange = 'transform';
    img.style.backfaceVisibility = 'hidden';
    img.style.opacity = String(opacity);
    imgRef.current = img;

    const pane = map.getPane('overlayPane');
    pane?.appendChild(img);

    const { topLeft, topRight, bottomLeft } = computeRotatedCorners(overlay.latLonBox);
    const centerLat = (overlay.latLonBox.north + overlay.latLonBox.south) / 2;
    const centerLng = (overlay.latLonBox.east + overlay.latLonBox.west) / 2;

    let rafId = 0;
    const updatePositionNow = () => {
      rafId = 0;
      const el = imgRef.current;
      if (!el) return;

      const pCenter = map.latLngToLayerPoint([centerLat, centerLng]);
      const pTL = map.latLngToLayerPoint([topLeft.lat, topLeft.lng]);
      const pTR = map.latLngToLayerPoint([topRight.lat, topRight.lng]);
      const pBL = map.latLngToLayerPoint([bottomLeft.lat, bottomLeft.lng]);

      const widthPx = Math.hypot(pTR.x - pTL.x, pTR.y - pTL.y);
      const heightPx = Math.hypot(pBL.x - pTL.x, pBL.y - pTL.y);
      const angleRad = Math.atan2(pTR.y - pTL.y, pTR.x - pTL.x);

      el.style.width = `${widthPx}px`;
      el.style.height = `${heightPx}px`;
      el.style.transform = `translate3d(${pCenter.x - widthPx / 2}px, ${
        pCenter.y - heightPx / 2
      }px, 0) rotate(${angleRad}rad)`;
    };

    const scheduleUpdate = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(updatePositionNow);
      }
    };

    updatePositionNow();
    map.on('zoom viewreset move zoomanim', scheduleUpdate);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      map.off('zoom viewreset move zoomanim', scheduleUpdate);
      if (imgRef.current && imgRef.current.parentNode) {
        imgRef.current.parentNode.removeChild(imgRef.current);
      }
      imgRef.current = null;
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
      }
    };
  }, [map, overlay]);

  useEffect(() => {
    if (imgRef.current) {
      imgRef.current.style.opacity = String(opacity);
    }
  }, [opacity]);

  return null;
}
