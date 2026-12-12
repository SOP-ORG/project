# Home: from scene to marketplace

The home page extends the existing Ensemble hero and the approved wine, silver
and bright-white identity. The hero, shared navigation, shop cards and footer
retain their existing behavior and branding.

## Composition

- The hero's torn-paper edge meets a light discovery area. Its display type is
  reused for headings; Arabic uses the hero's Noto Arabic families.
- Wedding, conference and graduation buttons change the occasion image, copy
  and relevant catalog links. Photos are explicitly labeled styling inspiration.
- A real search form sends a trimmed query to `/search?q=...`; an empty form
  opens `/search`. Five category links provide direct catalog navigation.
- Equipment remains the primary shopping grid with buy/rent filters. Popular
  products retain their real ranking, with a horizontally browsable mobile rail.
- Services combine an editorial image with two live listings and category filters.
  Packages and businesses use three-column desktop layouts.
- The inspiration gallery changes only when the visitor chooses a group. The
  previous automatic timer and second pinned scroll scene were removed; no
  video files existed for that scene. Real reviews take precedence; illustrative
  reviews are only shown when real reviews are unavailable and are labeled.
- Planning tools use an open wine-colored layout; steps, delivery information
  and partner registration complete the path into the existing footer.

## Motion and accessibility

The 3D hero remains the focal motion. Occasion/service image changes have a short
bounded transition; filters and gallery choices are direct user interactions.
Content is visible by default. Reduced motion removes image movement. Buttons
have keyboard focus, occasion buttons expose their pressed state, and image
group controls have labeled 44px targets. CSS uses logical properties for RTL.

Motion is assigned to the content rather than repeating a decorative separator.
Only planning and the final partner invitation retain torn paper, alongside the
existing hero and footer. Their separators occupy normal flow, clip their own
SVG geometry, and have no negative margins or overlap with adjacent controls.
The discovery category links remain completely visible.

Equipment and packages arrive in a capped cascade; popular items and companies
settle from a shallow perspective. The service photo opens sideways, while the
inspiration images open vertically with a small zoom settle. Booking steps
enter in reading order, respecting RTL. Static headings anchor each sequence.

The mask concepts were researched at 21st.dev:
https://21st.dev/@balick/components/mask-reveal and
https://dev.21st.dev/@unlumen/components/scroll-reveal-image.
Implemented natively with Angular and Web Animations; no gated source copied
and no dependencies added. Paper reuses the existing footer geometry utilities.

Observers register API-loaded cards and run each element once. Delays are capped
at 225ms. Frames, observers, listeners and animations are cleaned up on route
destruction. Keyboard focus immediately settles motion. Reduced motion keeps
all content visible and paper static. Scrolling is never intercepted.
