# Jordan public-source catalogue

27 bilingual editorial entries, researched on 12 December 2026: seven companies,
eight products/equipment ranges, seven services, three venues and two catering
services. See `src/app/core/data/jordan-catalog.ts` for each entry's source URL.

The homepage features these entries in place of its previous test merchant cards.
Products, services, venues, catering, companies, packages and global search expose
the catalogue ahead of the existing marketplace account listings. `/discover`
provides bilingual search and category filters. `/discover/:id` provides details,
the official source, published contact information and related company offerings.

The data is a public-source directory, not a set of authenticated merchant
accounts or a representation of a commercial partnership. No account records,
approval flags, sales, inventory quantities, reviews, ratings or orders are
created. Existing remote marketplace records are preserved. Entries link to the
provider for enquiries; they do not enter the cart or payment flow.

Only four floral products have published JOD prices, captured from Sedra's
official product pages. Prices are dated and labelled for confirmation. All
other prices and availability require provider confirmation. Rental equipment
entries describe published equipment ranges, without inventing specific models
or live stock. No fixed-price bundles have been invented.

Local image files under `public/images/jordan` are optimized from provider images.
`jordan-image-sources.json` records their original URLs; copyright remains with
the original owners. Existing mood images are labelled illustrative wherever
they substitute for a provider photo. The unused Jordan Valley promotional
poster is not shown as a venue or service photo.

Official sources:

- https://sedraflowers.com/ and its product / wedding pages
- https://tritecav.com/ and its audio, video, lighting and rigging pages
- https://www.extreme-productions.com/company-profile/
- https://landmarkamman.com/outside-catering/ and its wedding / meeting pages
- https://www.fairmont.com/en/hotels/amman/fairmont-amman/weddings.html
- https://hyper-events.com/
- https://jordan-valley.com/services

The design detector's missing-image rule cannot resolve Angular `[src]` bindings.
Its false-positive exception is limited to the two new directory templates;
local files and resolved browser images are independently checked.

The delegate-registration and legacy DJ-listing illustrations were replaced on
12 December 2026 with generated, sharper scenes of a conference check-in desk
and a reception DJ booth. Both are labelled illustrative. The exact DJ listing
uses the same asset on its catalogue card and detail page; no remote account or
price record is modified.
