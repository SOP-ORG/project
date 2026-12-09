# Equipment catalogue design

/products now shares the marketplace presentation system documented in market-lists.md. It uses MarketCardComponent and imports the page-scoped market-list.scss through product-list.page.scss. The TypeScript business-logic class and pricing helper are preserved.

Visible equipment facts: real title, image or labelled fallback, supplier, description, condition, offer type and existing purchase/rental prices. Search, category, offer, sorting, reset and load-more use their existing signals and behavior. No Git commands or remote data writes were performed.
