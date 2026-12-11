# Home search and offers

The home page adds two surfaces within the approved wine/silver/bright-white identity. Both support Arabic RTL, English, light/dark themes, keyboard navigation and small screens.

- `HomeSearchComponent` sits immediately below the public navbar, before the existing full-width hero scene. It submits a trimmed query to `/search?q=...`; blank input opens `/search` without a query. The existing search page handles products, venues, services, catering and companies. No new search endpoint or independent search index was introduced.
- `HomeOffersComponent` sits after the venue/service/catering section. It reads the same approved catalog as the rest of home; there are no additional API requests. It shows up to three in-stock product listings, prioritizing listings available for both sale and rental, then newest. Sale/rental/all filters link through to real product details and the matching equipment catalog filter.
- These are sale/rental listings, not discount campaigns. The current Product model has no campaign, original-price or discount fields. No promotional percentages, crossed-out prices or expiry claims are invented.
- All offered channels must have valid finite positive prices. Weekly/monthly rental units remain those set by the owner. A positive stock balance does not guarantee availability for a requested rental period; the on-page note explains dates and additional costs, and existing product/request pages check them.
- Loading, empty-filter and catalog-failure messages are localized. A catalog link remains available in each state. Prices use the shared market card and currency pipe.

Verification: offer selection and search navigation tests, existing search matching and translation-parity tests pass (17 tests). Browser checks cover desktop/mobile, both themes/languages, filter behavior, loading/empty/failure presentation and query transfer into the real search page. Production build succeeds with the project's existing budget/CommonJS warnings.
