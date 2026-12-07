// Builds an OBS Studio scene collection (Scene Collection → Import) wired to this customer's overlays.
// TikTok LIVE Studio has no import, so the launch page also lists the URLs to paste as Link sources.
import crypto from 'node:crypto';

export const SCENES = [
  { key: 'starting', name: 'Starting Soon', camera: false },
  { key: 'review', name: 'LIVE Review', camera: true },
  { key: 'brb', name: 'Be Right Back', camera: false },
  { key: 'ending', name: 'Ending', camera: false },
];

export function overlayUrl(base, id, key) {
  return key === 'review' ? `${base}/overlay/${id}` : `${base}/overlay/${id}/${key}`;
}

export function obsSceneCollection(cfg, base) {
  const uuid = () => crypto.randomUUID();
  const W = 1080, H = 1920;
  const sources = [];
  const browser = (name, url) => {
    const s = { id: 'browser_source', versioned_id: 'browser_source', name, uuid: uuid(), enabled: true, settings: { url, width: W, height: H, fps: 30, reroute_audio: false, restart_when_active: false, shutdown: false }, mixers: 0, volume: 1.0, muted: false, flags: 0 };
    sources.push(s);
    return s;
  };
  const camera = { id: 'dshow_input', versioned_id: 'dshow_input', name: 'Camera', uuid: uuid(), enabled: true, settings: {}, mixers: 255, volume: 1.0, flags: 0 };
  const mic = { id: 'wasapi_input_capture', versioned_id: 'wasapi_input_capture', name: 'Mic', uuid: uuid(), enabled: true, settings: { device_id: 'default' }, mixers: 255, volume: 1.0, flags: 0 };
  const desktop = { id: 'wasapi_output_capture', versioned_id: 'wasapi_output_capture', name: 'Song Audio (Desktop)', uuid: uuid(), enabled: true, settings: { device_id: 'default' }, mixers: 255, volume: 1.0, flags: 0 };
  sources.push(camera, mic, desktop);

  const item = (src, id, extra = {}) => ({
    name: src.name, source_uuid: src.uuid, visible: true, locked: false, id,
    pos: { x: 0, y: 0 }, rot: 0, scale: { x: 1, y: 1 }, align: 5,
    bounds_type: extra.fill ? 2 : 0, bounds_align: 0, bounds: { x: extra.fill ? W : 0, y: extra.fill ? H : 0 },
    crop_left: 0, crop_top: 0, crop_right: 0, crop_bottom: 0,
  });

  for (const sc of SCENES) {
    const overlay = browser(`${sc.name} Overlay`, overlayUrl(base, cfg.id, sc.key));
    const items = [];
    if (sc.camera) items.push(item(camera, 1, { fill: true }));
    items.push(item(overlay, items.length + 1));
    sources.push({ id: 'scene', versioned_id: 'scene', name: sc.name, uuid: uuid(), enabled: true, settings: { id_counter: items.length, custom_size: false, items }, mixers: 0, flags: 0 });
  }

  return {
    name: `${cfg.brand.showName || cfg.business.name} LIVE`,
    current_scene: 'Starting Soon',
    current_program_scene: 'Starting Soon',
    scene_order: SCENES.map((s) => ({ name: s.name })),
    sources,
    groups: [],
    transitions: [],
    current_transition: 'Fade',
    transition_duration: 300,
    quick_transitions: [],
    preview_locked: false,
    scaling_enabled: false,
    modules: {},
    DesktopAudioDevice1: undefined,
  };
}
