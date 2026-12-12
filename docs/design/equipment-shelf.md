# Equipment shelf trial

**Superseded by the user's next reference, the chatcn product-card design.** The shelf component, geometry helpers and scoped detector exception were removed. Current equipment listings use `EquipmentProductCardComponent`; the order view was retained as `ProductOrderViewComponent` under catalog. The following is a historical record of the trial, not the active home design. See `product-cards.md`.

Angular adaptation of the user-supplied **Product Shelf** reference by Aakash Mehra. The equipment-for-sale/rent section on home now uses a wall of floating shelves with up to twelve actual catalog products, four per row on desktop and two on narrow screens. The equipment catalog and other card sections keep their existing layouts.

Selecting a product lifts its image into a full-screen product view. Native Web Animations map the actual source and destination rectangles; closing reverses the transition, including when the entrance is interrupted. Pointer movement tilts the image and hands release velocity to a damped spring. Close/Escape restore the source position and keyboard focus; native modal behavior contains focus, and background scroll state is restored on close/navigation. Resizing regroups shelves without losing the return target. Reduced-motion users get immediate transitions and no tilt.

The product view inherits the existing `ProductDetailsPage` controller. It reuses fresh product/approved-owner loading, purchase/rental availability, quantity and combined-cart limits, rental dates, deposit/setup pricing, account restrictions and CartService. Guest sign-in keeps `/products/:id` as its destination. The view supplies real description/specification/rental-term accordions, actual product photos, shared currency formatting, and a link to the full reviews/comments page. The order controller loads only when a preview opens through Angular `@defer`; no React, shadcn, Tailwind, motion or extra npm dependency was added.

## Fidelity and asset limits

The reference uses custom SVG packaging with simulated rotation. This implementation uses the catalog's actual photographs, which include rectangular backgrounds and some seed/test products. It preserves those images instead of inventing equipment or unseen views. Dragging is explicitly labeled image tilt; it is not a real 360-degree model. Multiple photos are shown only when the product supplies them. No invented size options, review counts, discounts, delivery promises or pricing multipliers are used.

## Verification

39 focused tests pass, including source/destination geometry and reuse of the purchase/rental controller, stock limits, guest return URL, business account restrictions, existing pricing/availability and translation parity. Browser checks cover both themes/languages, 1440px/360px/320px layouts, opening/closing, interruption, dragging, focus containment/restoration, resize, reduced motion, and navigation cleanup. Authenticated cart operations are tested with controlled services, not a real customer account or external order. Production build succeeds with existing project warnings.

The regex detector reports three false missing-src findings for Angular-bound images in `equipment-shelf.component.html`. Each uses the catalog/gallery source and ImageFallbackDirective with a local fallback. Browser inspection confirmed nonempty sources and decoded dimensions. A narrow `broken-image=*` ignore is scoped to that template only; no other rule or file is suppressed for this trial.
