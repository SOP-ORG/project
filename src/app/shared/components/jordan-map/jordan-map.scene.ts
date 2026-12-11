import { Map, setWorkerUrl } from 'maplibre-gl';
import { AMMAN_CENTER } from './jordan-geography';

export interface MapColors {
  face: string;
  side: string;
  edge: string;
  marker: string;
}
export interface JordanMapScene {
  readonly ready: Promise<void>;
  resize(): void;
  reveal(reducedMotion: boolean): void;
  setActive(active: boolean): void;
  recolor(colors: MapColors): void;
  rotate(horizontal: number, vertical?: number): void;
  zoom(factor: number): void;
  reset(): void;
  dispose(): void;
}

const target = { center: AMMAN_CENTER, zoom: 15.8, pitch: 58, bearing: -24 };

/** Real Amman streets/buildings from OpenFreeMap/OpenStreetMap, loaded only near the footer. */
export function mountJordanMap(
  container: HTMLElement,
  initialColors: MapColors,
  labels: HTMLElement[],
  onLost: () => void,
): JordanMapScene {
  setWorkerUrl(new URL('maps/maplibre-gl-worker.mjs', document.baseURI).href);
  const host = document.createElement('div');
  Object.assign(host.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
  container.prepend(host);
  let map: Map;
  try {
    map = new Map({
      container: host,
      style: 'https://tiles.openfreemap.org/styles/bright',
      center: AMMAN_CENTER,
      zoom: 11.5,
      pitch: 0,
      bearing: -8,
      attributionControl: false,
      scrollZoom: false,
      keyboard: false,
      minZoom: 10,
      maxZoom: 18,
      maxPitch: 65,
      cooperativeGestures: true,
    });
  } catch (error) {
    host.remove();
    throw error;
  }
  let colors = initialColors,
    active = false,
    revealed = false,
    loaded = false,
    disposed = false;
  let pendingReveal: boolean | undefined;
  let resolveReady!: () => void, rejectReady!: (error: Error) => void;
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  const timeout = window.setTimeout(() => rejectReady(new Error('Map loading timed out')), 18000);
  const styleBuildings = () => {
    if (!map.getLayer('rattiva-buildings')) return;
    map.setPaintProperty('rattiva-buildings', 'fill-extrusion-color', colors.side);
  };
  const reveal = (reducedMotion: boolean) => {
    pendingReveal = reducedMotion;
    if (!loaded || !active || revealed) return;
    revealed = true;
    if (reducedMotion) map.jumpTo(target);
    else map.flyTo({ ...target, duration: 2200, essential: false });
  };
  map.on('load', () => {
    if (disposed) return;
    const style = map.getStyle();
    const label = style.layers?.find((layer) => layer.type === 'symbol')?.id;
    if (map.getSource('openmaptiles')) {
      map.addLayer(
        {
          id: 'rattiva-buildings',
          type: 'fill-extrusion',
          source: 'openmaptiles',
          'source-layer': 'building',
          minzoom: 13,
          paint: {
            'fill-extrusion-color': colors.side,
            'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 12],
            'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
            'fill-extrusion-opacity': 0.94,
            'fill-extrusion-vertical-gradient': true,
          },
        },
        label,
      );
    }
    map.setLight({
      anchor: 'viewport',
      color: '#ffffff',
      intensity: 0.55,
      position: [1.2, 180, 42],
    });
    loaded = true;
    clearTimeout(timeout);
    resolveReady();
    if (pendingReveal !== undefined) reveal(pendingReveal);
  });
  map.on('error', (event) => {
    if (!loaded && !map.getStyle()) {
      clearTimeout(timeout);
      rejectReady(new Error(event.error.message));
    }
  });
  map.on('webglcontextlost', () => {
    if (!disposed) onLost();
  });
  map.on('render', () => {
    if (disposed) return;
    const point = map.project(AMMAN_CENTER),
      label = labels[0];
    if (label) {
      label.style.left = `${point.x}px`;
      label.style.top = `${point.y - 10}px`;
    }
  });
  map.touchZoomRotate.disable();
  if (window.innerWidth <= 760) map.dragPan.disable();
  map.getCanvas().style.touchAction = 'pan-y pinch-zoom';
  return {
    ready,
    resize() {
      if (!disposed) map.resize();
    },
    reveal,
    setActive(value) {
      active = value;
      if (!value) map.stop();
      else if (pendingReveal !== undefined) reveal(pendingReveal);
    },
    recolor(value) {
      colors = value;
      if (loaded) styleBuildings();
    },
    rotate(horizontal, vertical = 0) {
      if (loaded)
        map.easeTo({
          bearing: map.getBearing() + horizontal * 60,
          pitch: Math.max(0, Math.min(65, map.getPitch() - vertical * 80)),
          duration: 240,
          essential: false,
        });
    },
    zoom(factor) {
      if (loaded)
        map.easeTo({
          zoom: Math.max(10, Math.min(18, map.getZoom() - Math.log2(factor))),
          duration: 240,
          essential: false,
        });
    },
    reset() {
      if (loaded) map.flyTo({ ...target, duration: 700, essential: false });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimeout(timeout);
      if (!loaded) rejectReady(new Error('Map disposed'));
      map.remove();
      host.remove();
    },
  };
}
