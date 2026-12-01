# Retail shop setup and daily checks

## What Jen approved

- Import the latest six distinct Faire orders, then exclude Rogue Jerky. Do not backfill a seventh order.
- Use confirmed in-store prices when matched. Faire suggested retail prices are drafts for review everywhere else.
- Free pickup at Areté in Carrboro; customers pay shipping.
- Item and shipping weights are internal only. Keep them in private shipping configuration, never in customer product descriptions or public catalogue fields. Product dimensions, pack counts, and nutrition information may remain visible.
- A shared member code for 10% off merchandise. The code lives in a private server setting, not the public catalogue.
- Use the existing **Decor by Arete** Stripe account (`acct_1SZwIEJtELSmNZj3`).
- Review Boulevard inventory manually when Jen asks in this chat. No recurring automation or direct Boulevard integration was authorized.
- Keep one unit of each product option out of the online allocation. Online stock is the reviewed Boulevard count minus one, minus active holds and paid orders not yet recorded in Boulevard, with a minimum of zero.
- Show a preview and obtain Jen's approval before pushing or merging website changes.

## Current state

The catalogue contains 20 products, 25 options, and 25 supplier photos. Fresh Catch is $10 from Boulevard. Other prices are drafts. Faire purchased quantities are never treated as available stock. The matching Fresh Catch Boulevard record was negative, and most new items were absent from the reports, so every online quantity starts at zero.

**Test credentials are now created and saved privately in Netlify.** The dedicated restricted Stripe key is named FloatArete retail website test, in the existing Arete Wellness Studio sandbox (`acct_1SZwIR2axPMAzA9c`) under Decor by Arete. A Shippo test token and random 32-byte inventory key are also saved. All six settings are marked Secret, scoped to Functions only: STRIPE_SECRET_KEY, SHIPPO_API_KEY, SHOP_ADMIN_KEY, SHOP_MODE=test, STRIPE_EXPECTED_ACCOUNT=the sandbox ID, and SHOP_CHECKOUT_ENABLED=0. Netlify required live-app values, so those contain test-only credentials too; real checkout remains disabled. No live credential, live payment, or carrier label has been created. The draft is uploaded as [review #57](https://github.com/squid-baby/Arete-website/pull/57), with its [separate shop preview](https://deploy-preview-57--arete-float-wellness.netlify.app/retail.html#shop). The hosted catalogue returned HTTP 200 with all 20 products. The sandbox now has a dedicated 10% once Coupon (`CggvEJaU`) and snapshot webhook (`we_1UhtHo2axPMAzA9c6LB0Npin`) for the three checkout events, using the preview function URL. Its signing secret is saved privately. Preview origin, member code, coupon ID, and sandbox tax readiness are saved. The sandbox head-office placeholder was replaced with the public Carrboro studio address; live Tax settings were not changed. SHOP_CHECKOUT_ENABLED is now 1 for Versions and remains 0 for the Live app. A rebuild, actual restricted-key request, simulated test stock, signed delivery, and user-led payment test still need verification. Never claim payment testing is complete from credential creation alone. The source catalogue has `checkoutEnabled: false`; the shipping configuration has `enabled: false`. Keep these closed until setup, real integration checks, physical stock, and price approval are complete.

Jen has signed into Shippo. Its default sender/return address matches the studio. A test token was generated under **Test Token** with Jen’s explicit approval and saved privately; no live token was generated. Stripe's current Tax settings show North Carolina and a services default category, so the shop must supply its own retail/food categories without changing Decor's account-wide default.

Nathan owns the Netlify team **Nates Ideas** (`oxbow-bract-4y`) containing the live project **arete-float-wellness**. Jen sent Nathan the handoff PDF; he invited **jen@floatarete.com**. The original Chrome Netlify session used Jen's other login and could only view deploys. We switched to the invited Google login, Jen accepted the pending team invitation herself, and the FloatArete **Keys and secrets** settings are now accessible. The user approved creating and saving dedicated Stripe/Shippo test credentials and a private inventory key. That credential setup is complete, as described above. This approval covers test access and secret storage; it does not authorize publishing the shop. There is no Netlify connector configured in the local Codex settings or available tools; the plugin search returned no match, so the setup uses Chrome. Persistent runtime credentials are separate from human Netlify access. Jen already has a scale and approved using Faire supplier weights for the items. Packaging sizes and weights remain unconfirmed.

Run the safe local preview after building:

```sh
npm run build
SHOP_MEMBER_CODE='<approved member code>' node scripts/preview-shop.mjs
```

Open `http://127.0.0.1:8765/retail.html#shop`. This preview can calculate the member discount, but cannot create orders, contact Stripe/Shippo, or write live inventory. It serves only `dist/`. Do not add credentials to the command above.

## Finish setup before opening orders

1. Confirm pricing, sellable stock, US shipping coverage, return terms, and pickup/shipping preparation time with Jen. Do not invent stock, package sizes, weights, or supplier claims.
2. With action-time permission before creating access, make a dedicated restricted Stripe key for this website. Use the approved merchant account above. Provide only the permissions required to retrieve the current merchant account, create/retrieve Checkout Sessions, create Customers, read Coupons, and create inline Products/Prices/shipping rates. Add webhook setup permissions only if needed for setup; remove those afterward. Verify actual restricted-key behavior in a Stripe sandbox.
3. Store credentials only in the existing Netlify site's private Functions settings. Do not put them in Git, browser code, public files, URLs, logs, screenshots, or chat. A restricted key can still create payment pages and access the permitted customer data; explain the scope and destination when asking for approval.
4. Create a dedicated Stripe **Coupon**, 10% off, duration once, for the member-code flow. Configure its ID privately. The public code is checked by our server and maps to this Coupon; do not enable all of Decor's promotion codes at Checkout. Verify discount rounding in actual Stripe checkout against mixed .99-price items.
5. Configure a signed webhook for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, and `checkout.session.expired` at `https://floatarete.com/.netlify/functions/stripe-webhook`. Other Decor events are ignored. Test signed delivery and retries before live payments.
6. Check the merchant's existing Stripe Tax settings, business location, registrations, and tax service charges with Jen. Do not enable paid services or submit tax registrations without the required approval. Confirm the food tax category separately; do not use the test fixture's category as legal/tax advice. Test pickup at the Carrboro store and shipping to a different billing address. Stripe uses a provided Customer's saved shipping address for tax when Checkout does not collect a replacement; pickup therefore uses the studio location, and delivery uses the signed, quoted destination. [Stripe's address rules](https://docs.stripe.com/tax/checkout/page).
7. Use the approved Faire supplier weights in `shop-shipping.json` as the item-weight baseline. Of 25 options, 23 have listed weights; 22 have accepted draft inputs and the Après Ski eye patches' 2 lb listing is held for a scale check. Original Chili Crunch and the Soy & Scallion 4-pack have no weight in the export and need a complete retail-unit weight. For rounded kilogram fields, the more precise supplier descriptions are retained (14 g for the double-pin brooch, 23 g for the hair clip); the draped brooch uses the 21 g upper end of its supplier range. Source values and reasons are stored beside each input. `verified` means the source was reviewed for use, not that Jen weighed the item. Faire distinguishes item and packaged weights; add the retail packaging, mailing materials, and box/mailer as appropriate, and measure outside package dimensions. Confirm packing rules for mixed and fragile orders. Jen already has a scale. Shipping stays disabled until the remaining inputs and account setup are ready. Quotes never buy labels; the owner purchases them separately when fulfilling orders. [Faire weight guidance](https://www.faire.com/support/articles/360006829831?section=9).
8. Complete a user-led test checkout in an isolated Stripe sandbox. Check discount, pickup name/email, destination, tax, shipping amount, receipt, success return, webhook delivery, stock reservation, expiry, and daily review. Never charge a real card as a test. Test-mode stock and settings must remain separate from production.
9. Show the finished preview, obtain the user's publishing approval, then push and merge using the existing site hosting. Set live stock only from reviewed counts. Open real checkout only after both pickup and shipping are verified.

### Private server settings

| Setting | Purpose |
| --- | --- |
| `SHOP_MODE` | `test` for sandbox; `live` only in production. Anything else stays preview. |
| `SHOP_ORIGIN` | Exact preview origin for sandbox; `https://floatarete.com` for live. |
| `STRIPE_SECRET_KEY` | Dedicated restricted secret, matching mode. |
| `STRIPE_EXPECTED_ACCOUNT` | Must equal the approved Decor merchant ID above. The server verifies it before checkout. |
| `STRIPE_WEBHOOK_SECRET` | Signing secret from this site's webhook, matching mode. |
| `SHOP_ADMIN_KEY` | Random 32+ character stock-management secret, also used to sign 15-minute shipping quotes. |
| `SHOP_CHECKOUT_ENABLED` | `1` only when ready. Setting it to `0` pauses new checkout; existing payment webhooks still settle. |
| `SHOP_TAX_READY` | `1` only after tax setup and fees have been reviewed and tested. |
| `SHOP_FOOD_TAX_CODE` | Confirmed Stripe tax category for the food items. |
| `SHOP_MEMBER_CODE` | Approved shared member code; case-insensitive. |
| `SHOP_MEMBER_COUPON_ID` | Dedicated valid 10% Stripe Coupon. |
| `SHIPPO_API_KEY` | Quote-only carrier access, matching the reviewed environment. |

Netlify production uses the `arete-retail-live` Blobs store; other environments use `arete-retail-test`. Conditional writes prevent two checkouts from reserving the last item. Keep live secrets scoped to production. Live checkout also requires Netlify's `CONTEXT=production`, the production origin, verified shipping configuration for every option, and source `checkoutEnabled: true`.

## Daily checks when Jen asks

Jen can say **“Check retail inventory.”** This is a manual request, not a background sync. Sign-in may be needed again. Use an up-to-date Boulevard inventory export and the shop's private stock endpoint. Match by SKU and option; never assume two similar names or pack sizes are equivalent.

1. Read the private shop inventory and its current `etag`. It includes active reservations and paid orders, plus `deductionsFromBoulevard.held` and `deductionsFromBoulevard.paidNotRecorded` totals by option.
2. Compare the latest Boulevard on-hand counts with paid online orders and stock changes already recorded in Boulevard. Confirm any ambiguous or negative quantities with Jen. Missing/unknown stock stays unavailable.
3. For each option, the server calculates **max(0, Boulevard count - 1 - active online holds - paid online units not yet recorded in Boulevard)**. The one-unit buffer applies separately to each option/SKU, once per reviewed count. Five in the shop means four online; two means one; one or fewer means zero. Unknown counts also mean zero. Never add an uncollected paid order back to available stock.
4. Show Jen a plain report: product/option, current online quantity, proposed quantity, and any mismatch. Obtain approval before changing business inventory. Once a paid order's stock change has actually been recorded in Boulevard, mark its attempt ID in `boulevardRecordedOrders`; this marker does not charge, restock, or alter Boulevard.
5. Preview the raw reviewed counts through the authenticated POST endpoint, then apply the same counts and confirmed recorded-order markers using PUT with the exact reviewed `etag`. The server applies the buffer and order deductions; do not subtract them manually first. A new order invalidates that version; reread and recalculate instead of overwriting it.

The private endpoint is `/.netlify/functions/shop?action=inventory`, authenticated with `Authorization: Bearer <SHOP_ADMIN_KEY>`. GET returns the snapshot and `stockBuffer: 1`. POST previews without writing. PUT applies. Both POST and PUT accept `{ "etag": "...", "boulevardOnHand": { "variant-id": 5 }, "boulevardRecordedOrders": ["paid-attempt-id"] }`. Submit raw current Boulevard counts, not already-reduced online counts. `null` means unknown/unavailable. Negative counts are flagged for review and produce zero online stock. The optional recorded-order list must contain paid orders and fresh counts must be included for every option in those orders. This keeps later checkout expiry from using an outdated count. Never expose the stock key in a public admin page or link.

Online checkout reserves units before payment and reduces available stock once. Stripe-confirmed expiry restores a reservation once, capped by the latest reviewed count minus the buffer and remaining order deductions. Clock expiry alone does not release stock. If a network failure creates a reservation with no known Stripe session ID, review the approved merchant's Stripe records and request logs before any adjustment; do not assume the customer was not charged. Refunds/cancellations do not automatically restock goods: confirm payment and physical stock before adjusting.

Daily checks leave a gap for in-studio sales between reviews. The approved one-item buffer reduces this risk; it is not a real-time Boulevard sync. Keep orders in Stripe and fulfill them manually; no website inventory update creates a second charge. Daily operation needs authorized access to the private stock workflow and relevant account records, but not a full Netlify dashboard login. Nathan should agree a secure day-to-day access method with Jen before removing temporary setup access.

Sandbox checkout may override the closed source catalogue only for explicitly enabled test mode in deploy-preview, branch-deploy, or dev contexts. Production retains the source checkout flag. Before a hosted preview can process a test order, configure its origin, signed webhook, test coupon/member settings, tax test readiness, and reviewed test inventory. Jen approved uploading the separate test preview; keep production checkout paused. She has not approved merging or publishing the shop. Actual shipping still needs the three scale checks and real packing rules.
