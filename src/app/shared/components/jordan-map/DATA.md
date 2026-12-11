# Footer Amman city map

MapLibre GL JS 6.22.0 renders real Amman streets and extruded building footprints from OpenFreeMap/OpenMapTiles/OpenStreetMap:

- Style: https://tiles.openfreemap.org/styles/bright
- Provider and attribution: https://openfreemap.org/quick_start/
- Building schema: OpenMapTiles `building`, `render_height` and `render_min_height`. Missing heights use a schematic 12m extrusion; this is not a surveying tool.

The camera starts at a high Amman overview and flies to city-center street/building detail, zoom 15.8, pitch 58°. The center is a geographic city marker, not a Rattiva office address. Reduced-motion users see the final view directly. No map key or location permission is needed; the map requires internet for styles, glyphs and geographic tiles.

`public/maps/maplibre-gl-worker.mjs` and `MAPLIBRE-LICENSE.txt` are copied from the pinned MapLibre npm package. Keep the worker version in sync when upgrading MapLibre. The renderer is lazy-loaded near the footer, removed on teardown, and has retry/external-map fallbacks.
