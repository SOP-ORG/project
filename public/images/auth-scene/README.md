# Auth truck photographic assets

Generated with the built-in `image_gen` tool for the user's request to make the auth truck feel realistic rather than game-like. These are synthetic concept images, not photographs of a claimed Rattiva fleet, inventory or premises.

- `equipment-atlas-v1.webp`: four alpha cutouts (banquet chair, table, PA speaker, tripod LED light), 1254 × 1254. Each symbol uses a bounded viewport in `scene-symbols.component.ts`; all roles share this one source.
- `loading-courtyard-v1.webp`: limestone loading courtyard background, 1122 × 1402.
- `truck-rear-v1.webp`: rear truck frame, cargo interior, chassis and tyres with alpha, 1182 × 1330. The rear door leaves are intentionally absent and are supplied by the existing animated CSS planes.

The three shipped images total 698,746 bytes. WebP encoding preserves transparency and dimensions; no generative visual content was redrawn in Python. Original PNGs remain in the image tool's generated-images directory. The application references only the files copied into this project.

Full prompts, source image filenames and generation method are recorded in [generation-prompts.json](generation-prompts.json). UI colors still come from the approved brand tokens; photographic materials retain their own natural colors, as allowed by DESIGN.md.
