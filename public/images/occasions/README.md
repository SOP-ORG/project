# Occasion hero preview assets

Four original AI-generated photographic cut-outs, created for this project on 2026-12-10 using the built-in Imagegen tool. These depict styling examples, not bookable venues or supplier inventory. Transparent WebP derivatives retain the generated alpha and total approximately 244 KB. Original PNGs remain in the Codex generated_images directory.

- `setting.webp`: porcelain plate, ivory napkin and silver cutlery, reused at six positions.
- `wedding.webp`: ivory and burgundy flowers.
- `conference.webp`: notebook, pen, place card and coffee.
- `graduation.webp`: mortarboard and diploma.

The round linen tabletop and small candles are drawn in CSS. The scene is layered 2D photography, not a WebGL/3D model. Entrance motion runs once on visibility; choosing an occasion decodes its asset before crossfading. There is no autoplay, idle render loop or scroll hijacking. Reduced-motion preferences disable the transitions.

The tabletop spans the entire hero, with no circular frame or side column. Photographic place settings enter around the viewport edges; the occasion-specific arrangement sits beside a clear central space for the title, description, search and actions. Occasion controls and editorial service links overlay the top and bottom of the scene. Statistics sit below the hero. Mobile repositions and crops the decorations at the edges to protect readability and controls.

The hero shares an entrance and occasion-change choreography. Web Animations use transforms and opacity, inherit in-flight values when interrupted, leave form state intact, and cancel for reduced motion, background tabs and component teardown. The full tabletop moves gently on each occasion change, without autoplay or continuous rotation.

Scroll adds a separate outer motion layer: the entire tabletop rotates, drifts and gently zooms while plates, candles and the centerpiece move at different depths. A native CSS sticky hero stays in view over 1.4 viewport heights of additional scroll distance. Its three thirds select Wedding, Conference and Graduation, including their headline and service links; upward scrolling reverses the order. Occasion buttons scroll to their matching third. Other scene images are prefetched after the first scene is ready, and the latest scroll choice wins during image decoding. The sticky hero releases normally at the end; no wheel or touch events are intercepted.

Mobile uses smaller movement. Passive listeners feed one requestAnimationFrame loop which stops after settling. Reduced motion clears decorative transforms while still selecting scenes from scroll position. All listeners are removed on teardown. Text, search and occasion controls remain outside the decorative motion layer.

The implementation is a user-requested preview awaiting visual acceptance. The previous homepage files are backed up outside the repository in the workspace `tmp/hero-before-occasion` directory. Suggested services navigate to existing catalog categories; they are editorial links, not AI recommendations or a claim of supplier availability.
