# Marketplace design — current implementation

Scope: /products, /services, /venues, /catering, /packages and /businesses. Rattiva palette and existing fonts; no Git commands.

All six routes use the presentation-only MarketCardComponent. The previous ItemCardComponent remains untouched for search, wishlist and other callers. The four list page classes retain their original members, pricing, filtering, pagination, data sources and routes; this is verified by AST comparison against pre-design backups.

Cards use start-aligned headings, provider names, a two-line description, relevant factual metadata, explicit price labels/units and detail/profile navigation. Equipment shows condition and separate purchase/rental prices. Venues show max guests; catering shows minimum guests where provided; packages show item count and attendees. Missing photos have a labelled fallback. Real records and photographs are unchanged; no ratings or availability claims are invented.

The shared list stylesheet provides individually labelled filters and three columns at medium desktop widths, four at wide widths, two on tablet and one on mobile. Light/dark, RTL/LTR and reduced motion are preserved.

Validation: original-class AST checks, production build, desktop visual review of product/service cards, all six route inspections, search/reset and guest-filter interaction checks, Arabic RTL dark-mode and mobile overflow checks. No browser console errors were observed.
