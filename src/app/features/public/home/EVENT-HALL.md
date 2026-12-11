# Event setup hero

Full-bleed, procedural Three.js architectural scene in the approved wine/silver/white palette. This is an illustrative model, not a venue or live supplier inventory. No external model or texture downloads, API keys, autoplay, or continuous render loop.

Native CSS sticky positioning keeps the hero in view over an additional 3.6 screen heights on desktop (2 on mobile), with four reversible stages:

1. A close view of the venue's tabletop and seating; links to venues and businesses.
2. Banquet tables, chairs, plates, stage, screen, speakers and lighting rig assemble; equipment sale/rental catalog filters.
3. Exhibition booths, catering buffet, flowers and greenery arrive; services/catering links.
4. The complete scene; packages and RFQ creation links.

The persistent planning CTA opens the existing event creation route. The supplier CTA opens registration. Clicking visible modeled objects routes to their matching catalog. Equivalent HTML category links provide keyboard access without requiring canvas interaction.

The renderer is dynamically imported on client render. Geometry and materials are shared where possible; pixel ratio is capped at 1.5 (1 on narrow screens), shadows at 2048px on desktop and 1024px on mobile. Scroll updates run outside Angular through passive listeners and a requestAnimationFrame loop which stops after settling and skips rendering offscreen/background tabs. Resize and setup trigger one render. Reduced motion follows scroll position without interpolating the assembly. Geometry, materials, texture, listeners, renderer and WebGL context are disposed on teardown. Context loss and unavailable WebGL show the existing courtyard brand image while all text, scroll steps, and catalog actions remain usable.

Realism preview: a perspective camera replaces the orthographic view. Rounded upholstered seats, beveled curved chair backs and splayed tubular legs replace box chairs. Shared radial cloth meshes have a hanging pleated hem; lathed porcelain plates and transparent stemware, folded napkins and silver cutlery complete each setting. Deterministic, locally generated weave/stone/perforated-grille textures add material variation without external downloads. A prefiltered studio environment gives metal and glass coherent reflections, warm directional daylight supplies contact shadows, and stage spotlights brighten during the final setup. Flowers use instanced petals. Furniture slides in with floor contact and fixed scale; the rig lowers from above. All new textures, environment targets and instancing resources are disposed with the scene. Shadows use 2048px on desktop and 1024px when initialized on mobile.

Mobile uses a farther-back camera path and vertical view offset to keep the subject above the content. The earlier tabletop preview is retained in its unused source files and the previous homepage is backed up in the workspace `tmp/before-event-hall` folder for comparison. This implementation is a preview pending the user's visual acceptance.

## Continuous camera preview

The user's Cabin-to-Sky reference is used for its scroll-driven storytelling grammar, not its aircraft, video assets, React/shadcn framework or fonts. The current Angular/Three.js implementation moves continuously along a centripetal camera curve: a close tabletop view, a move toward stage/screen/speakers, a catering view, then a long pullback to the complete venue. Furniture is already present in the opening shot; stage/services assemble ahead of the camera. The original empty-room overview is preserved in workspace `tmp/before-cinematic-hall`.

Desktop now has 3.6 viewport heights of additional scroll (mobile 2). The scroll position determines the exact camera pose, including on reverse scroll. Text beats use the same smoothed progress for a brief focus/opacity entrance and exit; CTA buttons remain usable throughout. The final shot recedes into a subtly rounded frame before the sticky section releases. Portrait framing pulls farther back and follows the subject vertically. Reduced-motion users hold a fixed wide camera pose while the content stages remain available, with no blur or camera travel. Camera tests verify continuity, deterministic reversal, portrait pullback and the held reduced-motion shot.
