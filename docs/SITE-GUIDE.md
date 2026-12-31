# How the site works, and known traps

Read this before you change the shop, the build, `_redirects`, or how pages load. Keep it short and current: when something here stops being true, fix this file in the same change.

## How pages are made
- Each page is an `.html` file in the project root. Most load React from unpkg.com and draw the page with a matching `.jsx` file (for example `retail.html` + `retail.jsx`).
- `npm run build` (`scripts/build.mjs`) copies the site into `dist/`, compiles the `.jsx` files, and writes each page's text into its HTML. Netlify publishes `dist/`.
- `scripts/product-pages.mjs` makes one page per shop product: `dist/shop/<slug>.html`. A `200` rule in `_redirects` shows it at `/shop/<slug>`.

## Code map
| Job | Where |
| --- | --- |
| Build: copy, compile, write page text into HTML | `scripts/build.mjs` |
| One page per product, its preview tags and schema | `scripts/product-pages.mjs` |
| Retail page layout and the shop/product switch | `retail.jsx` |
| Shop catalogue, labels, bag, checkout, product cards | `retail-shop.jsx` |
| Product page (`/shop/<slug>`) | `retail-product-page.jsx` |
| Shop server: catalogue, quotes, checkout, stock | `netlify/lib/shop-*.mjs` (`netlify/functions/` only routes requests) |
| Staff page `/admin`: orders, products, stock | `admin.html`, `admin.js`, `admin.css` |
| Every staff and agent job (one list of tools) | `netlify/lib/shop-admin.mjs` |
| Staff door (password) and agent door (MCP, agent key) | `netlify/lib/shop-admin-http.mjs`, `netlify/lib/shop-mcp.mjs`, sign-in in `shop-auth.mjs` |
| Owners page `/owners`: weekly numbers, to-dos, round-up | `owners.html`, `owners.js`, `owners-chart.js`, `owners.css` (shares `admin.css`) |
| Owners weekly business reports / validation / scheduled collectors | `owners-reporting.js` / `netlify/lib/owners-reporting.mjs` / `netlify/lib/owners-collect.mjs` and `netlify/functions/owners-weekly.mjs` |
| Automatic owners website traffic | `.github/workflows/owners-analytics.yml` requests short-lived Google access and calls `netlify/functions/owners-analytics.mjs` on the live site. |
| Owners service views, booking buttons, and website steps | `owners-journey.js` / `netlify/lib/owners-journey.mjs`, with events from `booking-notice.js` and `retail-shop.jsx`. See the matching and missing-data rules in `docs/OWNERS-GUIDE.md`. |
| Owners referral and AI sources | `netlify/lib/owners-acquisition.mjs` / `owners-reporting.js` |
| Owners marketing activity log and traffic comparisons | `owners-marketing.js` / `netlify/lib/owners-marketing.mjs` |
| Owners jobs / sums / Boulevard report reader / list of numbers | `netlify/lib/owners-tools.mjs` / `owners-summary.mjs` / `boulevard-report.mjs` / `owners-metrics.mjs` |
| Owners doors: own password and agent key, separate from staff | `netlify/lib/owners-doors.mjs`, guide in `docs/OWNERS-GUIDE.md` |
| Product edits: checks and shop rules / save queue / GitHub | `shop-catalog-edit.mjs` / `shop-drafts.mjs` / `shop-github.mjs` |
| Stock math (online = Boulevard count − 1) | `netlify/lib/shop-core.mjs` |
| Private storage (Netlify Blobs), opened fresh for every action. Never keep a store between calls: its pass expires. | `netlify/lib/shop-store.mjs` |
| Guide for Codex and Claude | `docs/SHOP-AGENT-GUIDE.md` (the `read_me_first` tool returns it) |
| Holiday hours | `scripts/build.mjs` adds `holiday-hours.js` on public pages with booking links. Dec 17–27, 2026 Eastern time. The pop-up appears once per browser day. The same pickup deadline stays visible in `retail-shop.jsx` even after dismissal. The first FAQ answer (`faq.html`) states the hours as plain text for search engines. After Dec 27, remove that line and its test in `tests/build.test.mjs`. |
| Booking buttons on every page | `booking-notice.js` |
| Local preview server | `scripts/preview-shop.mjs` (start) and `scripts/preview-server.mjs` (addresses, local React) |

Scripts on one page share their top-level names. The retail page loads `retail-shop.jsx`, then `retail-product-page.jsx`, then `retail.jsx`. Only the first one declares `const { useState, useEffect } = React`. A test checks this order.

## The shop
- The December 26 retail sale starts on publication and ends January 2, 2027 at midnight Eastern. `netlify/lib/shop-sale.mjs` supplies temporary unit prices on each customer request, including studio-only display ranges. Staff still see regular prices. The member code resumes when the sale ends. Shipping uses the discounted subtotal.
- `retail-shop.jsx` displays both prices and refreshes open bags at the cutoff. Checkout checks the expected total and sends the discounted unit prices to Stripe. Receipts keep the paid amounts. `netlify/functions/shop-sale-end.mjs` closes unpaid sale sessions starting at 05:00 UTC January 2 and retries for 31 minutes. A confirmed expiry releases the reservation.
- The product list is the JSON block `retail-catalog-data` inside `retail.html`. It is the only copy.
- Several parts read it, each by a different key:

| Reader | Key it uses |
| --- | --- |
| Product pages and links | product `slug` |
| Server shop functions (`netlify/lib/`), which read `retail.html` at run time | option (variant) `id` |
| Live stock record (Netlify Blobs) | option `id` |
| Shipping weights, `shop-shipping.json` | option `id` |
| Tax categories for food, `shop-tax.json` | product `id` |

  So: never change an `id` or a `slug`. To combine products, keep every option `id`, and check `shop-tax.json` for the product IDs that you remove.
- Live stock and prices come from the server function `/.netlify/functions/shop?action=catalog` after the page opens. The stock values saved in `retail.html` are `null`. Do not treat them as real stock.
- **Stock:** Boulevard's count is the true count. Online count = Boulevard count − 1, minus units in a checkout, minus paid online sales not yet entered in Boulevard. Jen can choose "sell the last one online too" per option. Counts are in Netlify Blobs (`inventory`), never in the code. Staff change them on `/admin`; agents use `set_stock`.
- **Staff page and agent door.** `/admin` (one staff password, 12-hour HttpOnly cookie) and the MCP address `/.netlify/functions/shop-mcp` (agent key) call the same tools in `shop-admin.mjs`, so the rules live in one place. A tool for staff only is marked `staffOnly`.
- **Product edits from `/admin` or agents** save at once to a queue in Netlify Blobs. Two quiet minutes later, the scheduled function `shop-publish` (every minute, live site only) commits them to `main` on GitHub in one commit, and Netlify rebuilds. Each edit is applied again to the newest files, so hand edits in between are kept. Needs `SHOP_GITHUB_TOKEN`. Taken-out products move to `shop-archive.json`, so their IDs and web addresses are never reused.
- **Owners page.** `/owners` has its own password, agent key and private storage (`arete-owners-live`). This repository is public: never write a real amount, target or goal in it. `admin.css` styles both private pages, so check both after you change it.
- **Weekly owner imports.** Use `import_weekly_report` for approved aggregate data. The optional scorecard fields fill only blanks. Automatic imports run only on the live site with read access scoped to the reporting service. See [OWNERS-GUIDE.md](OWNERS-GUIDE.md).
- The product list block is written in one fixed format (`serializeCatalog` in `shop-catalog-edit.mjs`): 2-space JSON. Keep that format when you edit it by hand, so the next saved edit changes only its own lines.
- Checkout settings are in Netlify's private settings, not in the code. `docs/SHOP-HANDOFF.md` holds setup history. Parts of it are out of date: check the code before you trust it.

## Known traps
- **`_redirects` order and old rules.** `/shop` sends visitors to `/retail.html`. Old Wix links (`/product-page/*`) also go to the shop. Read the whole file before you add an address. Netlify uses the first rule that matches, and a real file wins over a `200` rule.
- **Pages below the top folder.** Pages use short file addresses (`assets/...`, `styles.css`). A page under `/shop/` needs `<base href="/">`, so a link that starts with `#` goes to the home page. On such pages, do not use `#` links. Use a button, or a full path such as `/retail.html#shop`.
- **booking-notice.js** changes booking links after the page loads. It runs on every page, so test a booking button on any new kind of page.
- **Boulevard category names with a slash** need that slash encoded inside the booking path, as in Contrast Therapy. An unencoded slash splits the category and the booking card won't open.
- **Sauna + Red Light** opens 30 Minute Sauna in Boulevard. The marked buttons on the Red Light Therapy page explain where to select Red Light Therapy as an add-on. The same total is shown on the red light and sauna pages, in the FAQ, in the red light page's search markup, and in `llms.txt`.
- **React comes from unpkg.com.** If that site is blocked, pages stay blank. The local preview serves React from `node_modules` for this reason.
- **Other agents publish too.** The product list changes often, so pull just before you publish. In a merge conflict in the product list, keep both sides' lines when they change different fields.
- **Product edits go live in about 3 minutes, stock at once.** Do not tell Jen a product edit is live until `publish_status` says "live".
- **Tests share `dist/`.** Only `tests/build.test.mjs` runs the build. Other tests must not build or delete `dist/`, because test files run at the same time.

## Local preview
```sh
npm install                   # once: installs the tools the build and tests need
npm run build                 # makes dist/
node scripts/preview-shop.mjs # starts the preview
```
Open `http://127.0.0.1:8765/admin` for the staff page (password `preview-only`; sample orders and counts in memory, nothing real changes, no email is sent, and "going live" is acted out in memory). Open `http://127.0.0.1:8765/owners` for the owners page (same password, made-up numbers). Open `http://127.0.0.1:8765/retail.html#shop`, or a product page such as `http://127.0.0.1:8765/shop/fresh-catch-eye-patches`. The preview follows the `200` rules in `_redirects`, serves React from `node_modules`, and never takes payments. Stock shows as "Stock being checked", because the preview has no stock record. To stop the preview, press Ctrl+C.

## Checks
- `node --test` runs every check. It must pass before you publish.
- New features need new tests. Put build output checks in `tests/build.test.mjs` and other checks in their own test file.

## Project organization
AGENTS.md is the shared rulebook; CLAUDE.md points to it. Store context is in docs/online-store/CLAUDE_MEMO.md. Private operational records and unfinished historical copies live outside this repository. The build excludes docs, Markdown files, GitHub workflow files, local helper tools, output and private folders from the public site.
