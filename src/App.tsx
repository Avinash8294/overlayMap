import { useCallback, useEffect, useMemo, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Geolocation } from '@capacitor/geolocation';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { ArrowLeft, Menu } from 'lucide-react';
import { LayerMapLogo } from './components/LayerMapLogo';
import { NavDrawer } from './components/NavDrawer';
import { BackupScreen } from './screens/BackupScreen';
import { CompassScreen } from './screens/CompassScreen';
import { CreateOverlayScreen } from './screens/CreateOverlayScreen';
import { CropImageScreen } from './screens/CropImageScreen';
import { EditOverlayScreen } from './screens/EditOverlayScreen';
import { HomeScreen } from './screens/HomeScreen';
import { MapScreen } from './screens/MapScreen';
import { OfflineTilesScreen } from './screens/OfflineTilesScreen';
import { OverlaysScreen } from './screens/OverlaysScreen';
import { PointImageScreen } from './screens/PointImageScreen';
import { PointMapScreen } from './screens/PointMapScreen';
import { PreviewPdfScreen } from './screens/PreviewPdfScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { WaypointListDetailScreen } from './screens/WaypointListDetailScreen';
import { WaypointsScreen } from './screens/WaypointsScreen';
import type {
  AppSettings,
  GeoPoint,
  ImagePoint,
  OverlayWithBlob,
  OverlayWizardDraft,
  ScreenName,
  Waypoint,
  WaypointList,
} from './types';
import { computeLatLonBoxFromTiePoints } from './utils/geoMath';
import { parseGpxXml, serializeWaypointListToGpx } from './utils/gpx';
import { exportOverlayToKmz, parseKmzFile } from './utils/kmz';
import { shareOrDownloadBlob } from './utils/share';
import {
  DEFAULT_SETTINGS,
  deleteOverlay,
  deleteWaypointList,
  getAllOverlays,
  getAllWaypointLists,
  getSettings,
  saveOverlay,
  saveSettings,
  saveWaypointList,
  seedInitialDataIfNeeded,
} from './utils/storage';

interface IncomingFilePayload {
  path?: string;
  name?: string;
  mimeType?: string;
}

interface IncomingFilePluginInterface {
  getPendingFile(): Promise<IncomingFilePayload>;
  addListener(
    eventName: 'incomingFile',
    listenerFunc: (data: IncomingFilePayload) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const IncomingFile = registerPlugin<IncomingFilePluginInterface>('IncomingFile');

const EMPTY_DRAFT: OverlayWizardDraft = {
  mode: 'create',
  name: '',
  imageName: '',
  imageMime: 'image/png',
  imageWidth: 0,
  imageHeight: 0,
  imageBlob: null,
  tiePointA: { image: null, geo: null },
  tiePointB: { image: null, geo: null },
  activeSlot: 'A',
  step: 1,
};

export function App() {
  const [screen, setScreen] = useState<ScreenName>('home');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [overlays, setOverlays] = useState<OverlayWithBlob[]>([]);
  const [waypointLists, setWaypointLists] = useState<WaypointList[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [userLocation, setUserLocation] = useState<GeoPoint | null>(null);

  const [draft, setDraft] = useState<OverlayWizardDraft>(EMPTY_DRAFT);
  const [editingOverlayId, setEditingOverlayId] = useState<string | null>(null);
  const [previewOverlayId, setPreviewOverlayId] = useState<string | null>(null);
  const [activeWaypointListId, setActiveWaypointListId] = useState<string | null>(null);
  const [pendingPdfFile, setPendingPdfFile] = useState<File | null>(null);
  const [mapFocus, setMapFocus] = useState<{ lat: number; lng: number; zoom?: number } | null>(
    null
  );

  const reloadAll = useCallback(async () => {
    await seedInitialDataIfNeeded();
    const [ovs, lists, cfg] = await Promise.all([
      getAllOverlays(),
      getAllWaypointLists(),
      getSettings(),
    ]);
    setOverlays(ovs);
    setWaypointLists(lists);
    setSettings(cfg);
  }, []);

  useEffect(() => {
    reloadAll();
  }, [reloadAll]);

  const handleIncomingSharedFile = useCallback(
    async (payload: IncomingFilePayload) => {
      if (!payload?.path) return;
      try {
        const fileUrl = Capacitor.convertFileSrc(payload.path);
        const resp = await fetch(fileUrl);
        if (!resp.ok) return;
        const blob = await resp.blob();
        const name = payload.name || 'Shared File';
        const lower = name.toLowerCase();

        if (lower.endsWith('.gpx')) {
          const text = await blob.text();
          const list = parseGpxXml(text, name.replace(/\.gpx$/i, ''));
          await saveWaypointList(list);
          await reloadAll();
          setScreen('waypoints');
          return;
        }

        const ov = await parseKmzFile(blob, name.replace(/\.(kmz|zip)$/i, ''));
        await saveOverlay(ov);
        await reloadAll();
        setMapFocus({
          lat: (ov.latLonBox.north + ov.latLonBox.south) / 2,
          lng: (ov.latLonBox.east + ov.latLonBox.west) / 2,
          zoom: 15,
        });
        setScreen('map');
      } catch (err: any) {
        alert(`Failed to open shared file: ${err?.message || err}`);
      }
    },
    [reloadAll]
  );

  // Listen for "Open With" or "Share" KMZ/GPX intents on Android
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let removeListener: (() => void) | undefined;

    IncomingFile.getPendingFile()
      .then((payload) => {
        if (payload?.path) handleIncomingSharedFile(payload);
      })
      .catch(() => {});

    IncomingFile.addListener('incomingFile', (payload) => {
      handleIncomingSharedFile(payload);
    })
      .then((handle) => {
        removeListener = () => handle.remove();
      })
      .catch(() => {});

    return () => {
      removeListener?.();
    };
  }, [handleIncomingSharedFile]);

  // Wake Lock when Disable Screen Timeout is enabled
  useEffect(() => {
    let wakeLock: any = null;
    const isMapOrCompass = screen === 'map' || screen === 'compass' || screen === 'preview_overlay';
    if (settings.disableScreenTimeout && isMapOrCompass && 'wakeLock' in navigator) {
      (navigator as any).wakeLock
        .request('screen')
        .then((wl: any) => {
          wakeLock = wl;
        })
        .catch(() => {});
    }
    return () => {
      wakeLock?.release?.().catch?.(() => {});
    };
  }, [settings.disableScreenTimeout, screen]);

  const requestLocation = useCallback(async () => {
    try {
      if (Capacitor.isNativePlatform()) {
        const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true });
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        return;
      }
      if ('geolocation' in navigator) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          },
          () => {},
          { enableHighAccuracy: true }
        );
      }
    } catch {
      // Ignore permission denial
    }
  }, []);

  useEffect(() => {
    requestLocation();
  }, [requestLocation]);

  const handleUpdateSettings = async (next: AppSettings) => {
    setSettings(next);
    await saveSettings(next);
  };

  const editingOverlay = useMemo(
    () => overlays.find((o) => o.id === editingOverlayId) || null,
    [overlays, editingOverlayId]
  );

  const previewOverlay = useMemo(
    () => overlays.find((o) => o.id === previewOverlayId) || null,
    [overlays, previewOverlayId]
  );

  const activeWaypointList = useMemo(
    () => waypointLists.find((l) => l.id === activeWaypointListId) || null,
    [waypointLists, activeWaypointListId]
  );

  const targetWaypoint = useMemo(() => {
    if (!settings.targetWaypointId) return null;
    for (const list of waypointLists) {
      const found = list.waypoints.find((w) => w.id === settings.targetWaypointId);
      if (found) return found;
    }
    return null;
  }, [waypointLists, settings.targetWaypointId]);

  const handleSaveNewOverlay = async () => {
    if (
      !draft.imageBlob ||
      !draft.tiePointA.image ||
      !draft.tiePointA.geo ||
      !draft.tiePointB.image ||
      !draft.tiePointB.geo
    ) {
      return;
    }

    const t1 = { image: draft.tiePointA.image, geo: draft.tiePointA.geo };
    const t2 = { image: draft.tiePointB.image, geo: draft.tiePointB.geo };
    const box = computeLatLonBoxFromTiePoints(draft.imageWidth, draft.imageHeight, t1, t2);
    const now = Date.now();

    const newOv: OverlayWithBlob = {
      id: `ov_${now}_${Math.random().toString(36).slice(2, 7)}`,
      name: draft.name.trim() || 'Untitled Overlay',
      description: 'Created by LayerMap',
      imageName: draft.imageName || 'overlay.png',
      imageMime: draft.imageMime,
      imageWidth: draft.imageWidth,
      imageHeight: draft.imageHeight,
      imageSizeBytes: draft.imageBlob.size,
      visible: true,
      latLonBox: box,
      tiePoints: [t1, t2],
      imageBlob: draft.imageBlob,
      createdAt: now,
      updatedAt: now,
    };

    await saveOverlay(newOv);
    await reloadAll();
    setEditingOverlayId(newOv.id);
    setScreen('edit_overlay');
  };

  const handleUpdateExistingOverlay = async (next: OverlayWithBlob) => {
    await saveOverlay(next);
    setOverlays((prev) => prev.map((o) => (o.id === next.id ? next : o)));
  };

  const handlePointImageConfirm = async (pt: ImagePoint) => {
    if (draft.mode === 'create') {
      const next = { ...draft };
      if (draft.activeSlot === 'A') next.tiePointA = { ...next.tiePointA, image: pt };
      else next.tiePointB = { ...next.tiePointB, image: pt };
      setDraft(next);
      setScreen('create_overlay');
    } else if (editingOverlay) {
      const ties: [typeof editingOverlay.tiePoints[0], typeof editingOverlay.tiePoints[1]] = [
        { ...editingOverlay.tiePoints[0] },
        { ...editingOverlay.tiePoints[1] },
      ];
      if (draft.activeSlot === 'A') ties[0].image = pt;
      else ties[1].image = pt;
      const latLonBox = computeLatLonBoxFromTiePoints(
        editingOverlay.imageWidth,
        editingOverlay.imageHeight,
        ties[0],
        ties[1]
      );
      await handleUpdateExistingOverlay({
        ...editingOverlay,
        tiePoints: ties,
        latLonBox,
        updatedAt: Date.now(),
      });
      setScreen('edit_overlay');
    }
  };

  const handlePointMapConfirm = async (pt: GeoPoint) => {
    if (draft.mode === 'create') {
      const next = { ...draft };
      if (draft.activeSlot === 'A') next.tiePointA = { ...next.tiePointA, geo: pt };
      else next.tiePointB = { ...next.tiePointB, geo: pt };
      setDraft(next);
      setScreen('create_overlay');
    } else if (editingOverlay) {
      const ties: [typeof editingOverlay.tiePoints[0], typeof editingOverlay.tiePoints[1]] = [
        { ...editingOverlay.tiePoints[0] },
        { ...editingOverlay.tiePoints[1] },
      ];
      if (draft.activeSlot === 'A') ties[0].geo = pt;
      else ties[1].geo = pt;
      const latLonBox = computeLatLonBoxFromTiePoints(
        editingOverlay.imageWidth,
        editingOverlay.imageHeight,
        ties[0],
        ties[1]
      );
      await handleUpdateExistingOverlay({
        ...editingOverlay,
        tiePoints: ties,
        latLonBox,
        updatedAt: Date.now(),
      });
      setScreen('edit_overlay');
    }
  };

  const handleCreateCustomWaypoint = async (
    lat: number,
    lng: number,
    name: string,
    description: string
  ) => {
    let customList = waypointLists.find((l) => l.isCustom);
    const now = Date.now();
    if (!customList) {
      customList = {
        id: 'my_waypoints',
        name: 'My Waypoints',
        isCustom: true,
        visible: true,
        waypoints: [],
        createdAt: now,
        updatedAt: now,
      };
    }
    const newWpt: Waypoint = {
      id: `wpt_${now}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      description,
      lat,
      lng,
      createdAt: now,
    };
    const updated: WaypointList = {
      ...customList,
      waypoints: [...customList.waypoints, newWpt],
      updatedAt: now,
    };
    await saveWaypointList(updated);
    await reloadAll();
  };

  const handleEditWaypoint = async (listId: string, wpt: Waypoint) => {
    const list = waypointLists.find((l) => l.id === listId);
    if (!list) return;
    const exists = list.waypoints.some((w) => w.id === wpt.id);
    const nextWaypoints = exists
      ? list.waypoints.map((w) => (w.id === wpt.id ? wpt : w))
      : [...list.waypoints, wpt];
    await saveWaypointList({
      ...list,
      waypoints: nextWaypoints,
      updatedAt: Date.now(),
    });
    await reloadAll();
  };

  const handleDeleteWaypoint = async (listId: string, wptId: string) => {
    const list = waypointLists.find((l) => l.id === listId);
    if (!list) return;
    await saveWaypointList({
      ...list,
      waypoints: list.waypoints.filter((w) => w.id !== wptId),
      updatedAt: Date.now(),
    });
    if (settings.targetWaypointId === wptId) {
      await handleUpdateSettings({ ...settings, targetWaypointId: null });
    }
    await reloadAll();
  };

  const titleMap: Record<ScreenName, string> = {
    home: 'LayerMap',
    map: 'Map',
    overlays: 'Overlays',
    create_overlay: 'Create Overlay',
    edit_overlay: editingOverlay?.name || 'Edit Overlay',
    preview_overlay: `Preview: ${previewOverlay?.name || ''}`,
    point_image: `Pick Image Point ${draft.activeSlot}`,
    point_map: `Pick Map Point ${draft.activeSlot}`,
    crop_image: 'Crop Image',
    preview_pdf: 'Select PDF Page',
    waypoints: 'Waypoint Lists',
    waypoint_list_detail: activeWaypointList?.name || 'Waypoints',
    compass: 'Compass',
    settings: 'Settings',
    backup: 'Backup & Restore',
    offline_tiles: 'Offline Tiles & Storage',
  };

  const isSubScreen =
    screen === 'point_image' ||
    screen === 'point_map' ||
    screen === 'crop_image' ||
    screen === 'preview_pdf' ||
    screen === 'preview_overlay' ||
    screen === 'edit_overlay' ||
    screen === 'waypoints' ||
    screen === 'offline_tiles' ||
    screen === 'waypoint_list_detail';

  const handleBack = useCallback(() => {
    if (drawerOpen) {
      setDrawerOpen(false);
      return;
    }
    if (screen === 'point_image' || screen === 'point_map' || screen === 'crop_image') {
      setScreen(draft.mode === 'create' ? 'create_overlay' : 'edit_overlay');
    } else if (screen === 'preview_pdf') {
      setPendingPdfFile(null);
      setScreen('create_overlay');
    } else if (screen === 'preview_overlay') {
      setPreviewOverlayId(null);
      setScreen('edit_overlay');
    } else if (screen === 'edit_overlay') {
      setScreen('overlays');
    } else if (screen === 'waypoint_list_detail') {
      setScreen('waypoints');
    } else if (screen === 'waypoints' || screen === 'offline_tiles') {
      setScreen('settings');
    } else if (screen !== 'home') {
      setScreen('home');
    } else if (Capacitor.isNativePlatform()) {
      CapacitorApp.minimizeApp();
    }
  }, [drawerOpen, screen, draft.mode]);

  // Android hardware / gesture Back button handler
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let removeListener: (() => void) | undefined;
    CapacitorApp.addListener('backButton', () => {
      handleBack();
    }).then((handle) => {
      removeListener = () => handle.remove();
    });
    return () => {
      removeListener?.();
    };
  }, [handleBack]);

  return (
    <div className="app-shell">
      <header className="app-bar">
        {isSubScreen ? (
          <button className="icon-btn" onClick={handleBack} aria-label="Back">
            <ArrowLeft size={22} />
          </button>
        ) : (
          <button
            className="icon-btn"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open menu"
          >
            <Menu size={22} />
          </button>
        )}
        <div className="app-bar-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {screen === 'home' && <LayerMapLogo size={26} />}
          <span>{titleMap[screen]}</span>
        </div>
      </header>

      <NavDrawer
        open={drawerOpen}
        currentScreen={screen}
        onClose={() => setDrawerOpen(false)}
        onNavigate={(s) => {
          if (s === 'create_overlay') {
            setDraft({ ...EMPTY_DRAFT, mode: 'create' });
          }
          setScreen(s);
        }}
      />

      {screen === 'home' && (
        <HomeScreen
          overlays={overlays}
          waypointLists={waypointLists}
          settings={settings}
          onNavigate={setScreen}
          onStartCreate={() => {
            setDraft({ ...EMPTY_DRAFT, mode: 'create' });
            setScreen('create_overlay');
          }}
        />
      )}

      {(screen === 'map' || screen === 'preview_overlay') && (
        <MapScreen
          overlays={overlays}
          waypointLists={waypointLists}
          settings={settings}
          userLocation={userLocation}
          previewOverlay={screen === 'preview_overlay' ? previewOverlay : null}
          focusLatLng={mapFocus}
          onUpdateSettings={handleUpdateSettings}
          onCreateCustomWaypoint={handleCreateCustomWaypoint}
          onEditWaypoint={handleEditWaypoint}
          onDeleteWaypoint={handleDeleteWaypoint}
          onRequestLocation={requestLocation}
        />
      )}

      {screen === 'overlays' && (
        <OverlaysScreen
          overlays={overlays}
          onToggleVisible={async (ov) => {
            await handleUpdateExistingOverlay({
              ...ov,
              visible: !ov.visible,
              updatedAt: Date.now(),
            });
          }}
          onEdit={(ov) => {
            setEditingOverlayId(ov.id);
            setScreen('edit_overlay');
          }}
          onShowOnMap={(ov) => {
            setMapFocus({
              lat: (ov.latLonBox.north + ov.latLonBox.south) / 2,
              lng: (ov.latLonBox.east + ov.latLonBox.west) / 2,
              zoom: 15,
            });
            setScreen('map');
          }}
          onShare={async (ov) => {
            const kmz = await exportOverlayToKmz(ov);
            const safe = ov.name.replace(/[^a-zA-Z0-9._-]/g, '_');
            await shareOrDownloadBlob(kmz, `${safe}.kmz`, ov.name);
          }}
          onDelete={async (ov) => {
            if (confirm(`Delete overlay "${ov.name}"?`)) {
              await deleteOverlay(ov.id);
              await reloadAll();
            }
          }}
          onCreateNew={() => {
            setDraft({ ...EMPTY_DRAFT, mode: 'create' });
            setScreen('create_overlay');
          }}
          onImportKmz={async (file) => {
            const ov = await parseKmzFile(file, file.name.replace(/\.kmz$/i, ''));
            await saveOverlay(ov);
            await reloadAll();
          }}
        />
      )}

      {screen === 'create_overlay' && (
        <CreateOverlayScreen
          draft={draft}
          importSizeLimit={settings.importImageSize}
          onUpdateDraft={setDraft}
          onOpenPdfPicker={(file) => {
            setPendingPdfFile(file);
            setScreen('preview_pdf');
          }}
          onCropImage={() => {
            setDraft((d) => ({ ...d, mode: 'create' }));
            setScreen('crop_image');
          }}
          onPickImagePoint={(slot) => {
            setDraft((d) => ({ ...d, mode: 'create', activeSlot: slot }));
            setScreen('point_image');
          }}
          onPickMapPoint={(slot) => {
            setDraft((d) => ({ ...d, mode: 'create', activeSlot: slot }));
            setScreen('point_map');
          }}
          onSaveOverlay={handleSaveNewOverlay}
        />
      )}

      {screen === 'edit_overlay' && editingOverlay && (
        <EditOverlayScreen
          overlay={editingOverlay}
          importSizeLimit={settings.importImageSize}
          onUpdate={handleUpdateExistingOverlay}
          onCropImage={() => {
            setDraft({ ...EMPTY_DRAFT, mode: 'edit' });
            setScreen('crop_image');
          }}
          onPickImagePoint={(slot) => {
            setDraft({ ...EMPTY_DRAFT, mode: 'edit', activeSlot: slot });
            setScreen('point_image');
          }}
          onPickMapPoint={(slot) => {
            setDraft({ ...EMPTY_DRAFT, mode: 'edit', activeSlot: slot });
            setScreen('point_map');
          }}
          onPreview={() => {
            setPreviewOverlayId(editingOverlay.id);
            setMapFocus({
              lat: (editingOverlay.latLonBox.north + editingOverlay.latLonBox.south) / 2,
              lng: (editingOverlay.latLonBox.east + editingOverlay.latLonBox.west) / 2,
              zoom: 15,
            });
            setScreen('preview_overlay');
          }}
          onShowOnMap={() => {
            setMapFocus({
              lat: (editingOverlay.latLonBox.north + editingOverlay.latLonBox.south) / 2,
              lng: (editingOverlay.latLonBox.east + editingOverlay.latLonBox.west) / 2,
              zoom: 15,
            });
            setScreen('map');
          }}
          onShare={async () => {
            const kmz = await exportOverlayToKmz(editingOverlay);
            const safe = editingOverlay.name.replace(/[^a-zA-Z0-9._-]/g, '_');
            await shareOrDownloadBlob(kmz, `${safe}.kmz`, editingOverlay.name);
          }}
          onDelete={async () => {
            if (confirm(`Delete "${editingOverlay.name}"?`)) {
              await deleteOverlay(editingOverlay.id);
              await reloadAll();
              setScreen('overlays');
            }
          }}
        />
      )}

      {screen === 'preview_pdf' && pendingPdfFile && (
        <PreviewPdfScreen
          pdfFile={pendingPdfFile}
          importSizeLimit={settings.importImageSize}
          onSelectPage={(blob, width, height, suggestedName, openCrop) => {
            setDraft((d) => ({
              ...d,
              mode: 'create',
              name: d.name || suggestedName,
              imageName: `${suggestedName}.png`,
              imageMime: 'image/png',
              imageWidth: width,
              imageHeight: height,
              imageBlob: blob,
              tiePointA: { image: null, geo: null },
              tiePointB: { image: null, geo: null },
              step: 2,
            }));
            setPendingPdfFile(null);
            setScreen(openCrop ? 'crop_image' : 'create_overlay');
          }}
          onCancel={() => {
            setPendingPdfFile(null);
            setScreen('create_overlay');
          }}
        />
      )}

      {screen === 'crop_image' && (
        <CropImageScreen
          imageBlob={
            (draft.mode === 'create' ? draft.imageBlob : editingOverlay?.imageBlob) as Blob
          }
          imageWidth={
            draft.mode === 'create' ? draft.imageWidth : editingOverlay?.imageWidth || 0
          }
          imageHeight={
            draft.mode === 'create' ? draft.imageHeight : editingOverlay?.imageHeight || 0
          }
          onConfirm={async (croppedBlob, width, height) => {
            if (draft.mode === 'create') {
              setDraft((d) => ({
                ...d,
                imageBlob: croppedBlob,
                imageWidth: width,
                imageHeight: height,
                tiePointA: { image: null, geo: null },
                tiePointB: { image: null, geo: null },
              }));
              setScreen('create_overlay');
            } else if (editingOverlay) {
              await handleUpdateExistingOverlay({
                ...editingOverlay,
                imageBlob: croppedBlob,
                imageWidth: width,
                imageHeight: height,
                imageSizeBytes: croppedBlob.size,
                updatedAt: Date.now(),
              });
              setScreen('edit_overlay');
            }
          }}
          onCancel={handleBack}
        />
      )}

      {screen === 'point_image' && (
        <PointImageScreen
          imageBlob={
            (draft.mode === 'create' ? draft.imageBlob : editingOverlay?.imageBlob) as Blob
          }
          imageWidth={
            draft.mode === 'create' ? draft.imageWidth : editingOverlay?.imageWidth || 0
          }
          imageHeight={
            draft.mode === 'create' ? draft.imageHeight : editingOverlay?.imageHeight || 0
          }
          slot={draft.activeSlot}
          initialPoint={
            draft.mode === 'create'
              ? draft.activeSlot === 'A'
                ? draft.tiePointA.image
                : draft.tiePointB.image
              : editingOverlay
              ? editingOverlay.tiePoints[draft.activeSlot === 'A' ? 0 : 1].image
              : null
          }
          otherPoint={
            draft.mode === 'create'
              ? draft.activeSlot === 'A'
                ? draft.tiePointB.image
                : draft.tiePointA.image
              : editingOverlay
              ? editingOverlay.tiePoints[draft.activeSlot === 'A' ? 1 : 0].image
              : null
          }
          onConfirm={handlePointImageConfirm}
          onCancel={handleBack}
        />
      )}

      {screen === 'point_map' && (
        <PointMapScreen
          slot={draft.activeSlot}
          initialPoint={
            draft.mode === 'create'
              ? draft.activeSlot === 'A'
                ? draft.tiePointA.geo
                : draft.tiePointB.geo
              : editingOverlay
              ? editingOverlay.tiePoints[draft.activeSlot === 'A' ? 0 : 1].geo
              : null
          }
          otherPoint={
            draft.mode === 'create'
              ? draft.activeSlot === 'A'
                ? draft.tiePointB.geo
                : draft.tiePointA.geo
              : editingOverlay
              ? editingOverlay.tiePoints[draft.activeSlot === 'A' ? 1 : 0].geo
              : null
          }
          onConfirm={handlePointMapConfirm}
          onCancel={handleBack}
        />
      )}

      {screen === 'waypoints' && (
        <WaypointsScreen
          lists={waypointLists}
          onToggleVisible={async (list) => {
            await saveWaypointList({
              ...list,
              visible: !list.visible,
              updatedAt: Date.now(),
            });
            await reloadAll();
          }}
          onOpenList={(list) => {
            setActiveWaypointListId(list.id);
            setScreen('waypoint_list_detail');
          }}
          onShareList={async (list) => {
            const gpx = serializeWaypointListToGpx(list);
            const blob = new Blob([gpx], { type: 'application/gpx+xml' });
            const safe = list.name.replace(/[^a-zA-Z0-9._-]/g, '_');
            await shareOrDownloadBlob(blob, `${safe}.gpx`, list.name);
          }}
          onDeleteList={async (list) => {
            if (confirm(`Delete waypoint list "${list.name}"?`)) {
              await deleteWaypointList(list.id);
              await reloadAll();
            }
          }}
          onImportGpx={async (file) => {
            const text = await file.text();
            const list = parseGpxXml(text, file.name.replace(/\.gpx$/i, ''));
            await saveWaypointList(list);
            await reloadAll();
          }}
          onCreateList={async (name) => {
            const now = Date.now();
            await saveWaypointList({
              id: `wptlist_${now}_${Math.random().toString(36).slice(2, 6)}`,
              name,
              isCustom: false,
              visible: true,
              waypoints: [],
              createdAt: now,
              updatedAt: now,
            });
            await reloadAll();
          }}
        />
      )}

      {screen === 'waypoint_list_detail' && activeWaypointList && (
        <WaypointListDetailScreen
          list={activeWaypointList}
          targetWaypointId={settings.targetWaypointId}
          userLocation={userLocation}
          distanceUnits={settings.distanceUnits}
          onSetTarget={(id) => handleUpdateSettings({ ...settings, targetWaypointId: id })}
          onViewOnMap={(wpt) => {
            setMapFocus({ lat: wpt.lat, lng: wpt.lng, zoom: 16 });
            setScreen('map');
          }}
          onSaveWaypoint={(wpt) => handleEditWaypoint(activeWaypointList.id, wpt)}
          onDeleteWaypoint={(wptId) => handleDeleteWaypoint(activeWaypointList.id, wptId)}
        />
      )}

      {screen === 'compass' && (
        <CompassScreen
          userLocation={userLocation}
          targetWaypoint={targetWaypoint}
          distanceUnits={settings.distanceUnits}
          onRequestLocation={requestLocation}
        />
      )}

      {screen === 'settings' && (
        <SettingsScreen
          settings={settings}
          onUpdate={handleUpdateSettings}
          onNavigate={setScreen}
        />
      )}

      {screen === 'backup' && (
        <BackupScreen
          overlays={overlays}
          waypointLists={waypointLists}
          onReloadAll={reloadAll}
        />
      )}

      {screen === 'offline_tiles' && (
        <OfflineTilesScreen
          overlays={overlays}
          settings={settings}
          onViewAreaOnMap={(area) => {
            setMapFocus({
              lat: (area.bounds.north + area.bounds.south) / 2,
              lng: (area.bounds.east + area.bounds.west) / 2,
              zoom: Math.max(area.minZoom, Math.min(18, area.maxZoom - 1)),
            });
            setScreen('map');
          }}
        />
      )}
    </div>
  );
}
export default App;
