# Rattiva visual identity — wine, silver and bright white

**Officially approved by the user on 2026-12-10 for the entire platform and every role.**
This is the approved brighter-white revision of the wine/silver design.

| Role                              | Value                             |
| --------------------------------- | --------------------------------- |
| Wine / hover                      | `#4C2030` / `#3B1724`             |
| Silver / hover                    | `#C5C9CE` / `#D6D9DE`             |
| Bright canvas                     | `#FCFCFD`, fading to white        |
| White surface                     | `#FFFFFF`                         |
| Ink / muted                       | `#26232B` / `#615C69`             |
| Divider / field outline / focus   | `#DBD8DE` / `#847B89` / `#735373` |
| Subtle selected / neutral surface | `#FAF8FA` / `#F6F6F7`             |

## Component rules

- Primary light-theme actions: white on wine. Hero/footer CTA: wine on silver. Secondary controls: wine outline.
- Keep light backgrounds bright and neutral; cards are white. The dashboard glow is limited to 8% in light mode.
- Dark surfaces use charcoal/plum, white text and silver actions. Semantic text and state colors must remain readable in both themes.
- Success, pending, error and information retain their distinct labeled/icon states from the supplied reference.
- Preserve the compact navbar, transparent preference/account controls, current layouts, fonts and theme animation.
- Charts use distinct theme-aware colors from the same palette, with labels and legends.
- Print documents, QR labels and signature canvases keep reliable white paper and dark ink. User photos retain their actual colors.

## Shared implementation and coverage

`src/styles/_brand-palette.scss` is the single source of semantic light/dark colors.
`src/styles/_material-palette.scss` supplies Material tonal palettes generated from the approved seeds.
`src/styles/_themes.scss` applies the same mixins to the root, dashboard shells and editor overlays.

This identity applies to public pages, authentication, customer planning/RFQ/cart/checkout, AI tools, company, service provider, delivery company, delivery worker and admin cycles. Buttons, tables, forms, cards, badges, calendars, menus, dialogs, focus/selection states, navbar and footer all consume these shared colors.

Future components must use these tokens rather than creating per-role palettes or restoring the previous red, teal/gold or olive/butter identities.

## Footer map

A compact Amman city map sits within the upper wine-colored footer. It starts high above the city and gently flies down to real streets and 3D building footprints when visible. Silver/wine buildings match the identity. Reduced-motion users see the final view immediately. The map engine loads only near the footer, does not run an idle animation loop, and does not capture mouse-wheel page scrolling. Zoom/reset controls and keyboard rotation are available. If WebGL or the external map provider is unavailable, show a clear fallback with retry and an external Amman map link. Data attribution remains visible. See `src/app/shared/components/jordan-map/DATA.md` for provider/worker details.
