# Private Orders and email preview

> **Update, December 2026:** the orders page moved into the staff dashboard at `/admin` (see `docs/online-store/INVENTORY-DASHBOARD-HANDOFF.md`). `orders.html` and `SHOP_ORDERS_KEY` are gone. The email notes below are still true. `node scripts/preview-orders.mjs` now makes only the email previews.

## Current state

Implemented locally; not pushed, merged, or published. The existing shop preview and production checkout remain unchanged. The owner requires review before publication.

Owner inbox and customer reply address: **theteam@floatarete.com**.
Sender: **Areté <shop@orders.floatarete.com>**.

Review links:
- http://127.0.0.1:8877/orders.html?preview=1
- http://127.0.0.1:8877/order-email-preview.html

These previews use invented sample orders; buttons do not send email. Generate with `node scripts/preview-orders.mjs` and serve only `/tmp/arete-orders-preview` on loopback port 8877. Screenshot: `/tmp/arete-orders-preview/finished-orders-preview.jpg`.

## Implemented

- Private order history, pickup-ready/collected statuses, shipping updates with carrier and tracking.
- Owner new-order notifications and customer receipts after a verified paid checkout event.
- Shared HTML/plain-text templates with itemization, subtotal, discount, shipping, tax, total and delivery details. All customer-provided HTML is escaped.
- Durable mail ledger and provider idempotency prevent duplicate receipts during webhook retries. Partial failures retry only unsent messages. Uncertain sends older than 23 hours require delivery review before retrying outside the provider's deduplication window.
- Conditional writes preserve paid-order and fulfillment state under concurrent requests. Failed fulfillment emails leave the update pending rather than falsely marking the order fulfilled.
- Private sign-in code stays in page memory; never in URLs/local storage. Existing function rate limit and strict same-origin mutation protections apply.
- Preview mail delivery is restricted to the configured test inbox. Live sending requires live mode, production context and production origin.
- Private order log reports email acceptance without exposing credentials or provider payloads.
- Test-only authenticated sample-email action sends the four templates exclusively to theteam@floatarete.com, without charging a card, purchasing labels, changing inventory or creating hosted sample orders. It is unavailable in production.

## Account setup completed, December 1, 2026

The owner created Resend workspace `floatarete` and approved the three verification records, a domain-restricted send-only connection stored in test settings, and a separate private Orders sign-in code.

Wix domain administration is under the owner's original personal Gmail login; the jen@floatarete.com Wix login had no domains. Authoritative nameservers are ns2.wixdns.net/ns3.wixdns.net. Website hosting remains Netlify.

Added exactly these Resend records; preserved the website A/www records and all five Google Workspace MX records:
- TXT `resend._domainkey.orders`: Resend's public DKIM value.
- CNAME `rsend.orders`: `rsend.forge.rmta.net`.
- CNAME `send.orders`: `send.forge.rmta.net`.

Resend domain `orders.floatarete.com` (ID `a25c92df-48d9-43db-b91e-98b9e3feeae1`) is **Verified**, **Forge Ready**, North Virginia. Receiving remains off. Public authoritative and Cloudflare DNS checks passed.

Created Resend key **Areté orders preview**, permission **Sending access**, domain **orders.floatarete.com**. No key value is recorded in source or chat. Stored it in Netlify as Secret, Functions-only `RESEND_API_KEY`, real value for Versions only. Netlify requires a Live value: that is the invalid placeholder `disabled`, not the real credential. Branch/other contexts inherit the disabled value.

Stored a separate random Secret, Functions-only `SHOP_ORDERS_KEY` for Versions. Live placeholder `disabled` is shorter than the required key length, so live access fails closed. Owner will need secure handoff of the private Orders code when activating the hosted preview; the current CUA session retains the code in memory. If lost, rotate only the test code with appropriate owner authorization rather than exposing other shop credentials.

Other Netlify values:
- `SHOP_EMAIL_ENABLED`: Live=0, Versions=1; Functions only.
- `SHOP_ORDERS_ENABLED`: Live=0, Versions=1; Functions only.
- Versions only: `SHOP_EMAIL_FROM=Areté <shop@orders.floatarete.com>`.
- Versions only: `SHOP_EMAIL_REPLY_TO`, `SHOP_ORDER_EMAIL`, `SHOP_EMAIL_TEST_RECIPIENT` all `theteam@floatarete.com`.
- Live sender/recipient values are unset. Existing Stripe/customer receipt settings were not changed, avoiding effects on Decor and duplicate receipts.

## Verification completed

- 238 full-suite checks passed, including 18 focused order/email tests; production build passed; `git diff --check` and browser script syntax checks passed.
- Browser sample shipping controls and email layouts checked. Preview shipping example matches the approved $10 policy.
- Ran `scripts/email-delivery-preview.mjs` as a loopback-only delivery harness on port 8878, using the real orderTools adapter, actual restricted Resend key, and actual shared templates. Key held only in process memory, entered through a password form, never printed or saved. All four sample requests succeeded. The private test route exercised the same backend adapter as fulfillment and paid-order messages.
- Resend shows **Delivered** for all four messages to **theteam@floatarete.com** at approximately 2:04 PM Eastern, December 1. Verified receipt sender, reply-to, items, discount, total and pickup instructions. Verified shipped message carrier, tracking number and $10 shipping total.
- Owner confirmed: **Yes, all four arrived** in theteam@floatarete.com. Provider delivery status and owner inbox confirmation both passed. The assistant did not directly inspect the team inbox; the connected/default Gmail account is jen@floatarete.com.
- Delivery IDs: owner `01a232fe-28e1-790d-a1b7-d5a6a75e0c8a`; receipt `01a232fe-2987-799d-9624-ab21da6b7b41`; pickup `01a232fe-29ed-72fb-8b66-bbc36fcef6ab`; shipping `01a232fe-2a43-72d6-88f0-497b3b594999`.
- Closed the local delivery browser tab and stopped its temporary server after verification, clearing that process's in-memory key. The separate static sample preview remains available.

## Before launch

Await owner approval of the finished preview. Keep production flags disabled until that approval and the separate shop-launch requirements are met. The owner explicitly approved uploading to draft PR #57, branch `codex/retail-online-shop`. Source is uploaded; production remains unchanged. Hosted sandbox pickup checkout TIW8OF8Q passed at $28.98, appeared automatically in Orders, sent delivered owner/receipt/pickup messages, and persisted collected status after refresh. Shipping checkout TCQSI9RA passed at $24.99 ($14.99 merchandise + $10 shipping). Testing found and fixed a missing shipping-rate tax behavior; shipping now specifies exclusive tax and Stripe shipping tax code. Both sandbox payments calculated $0 tax, so these tests do not establish live tax registration readiness. Deployed quote checks returned $10 shipping at $97.93 merchandise and free shipping at $111.92.

Paid orders created before the feature is enabled are not imported automatically. Order history is paginated internally and explicitly stops above 1,000 records rather than silently omitting orders. Refund/cancellation processing stays manual in Stripe. Preserve unrelated retail.html edits belonging to another task when committing this work.

## Hosted end-to-end result

December 1: Both sandbox checkouts completed through hosted Stripe and returned payment confirmation. Private Orders sign-in and unauthenticated rejection passed. Shipping address and $10 fee persisted. The owner notification and receipt for each order, pickup-ready message, and shipping confirmation all show Delivered in Resend (six messages). Shipping update used explicitly fictitious carrier/tracking `USPS — SAMPLE TEST` / `SAMPLE940011123456789`; no label purchased. Orders persisted COLLECTED and SHIPPED after refresh; Shipped filter worked. Screenshot: `/tmp/arete-orders-preview/completed-checkout-orders.jpg`. No live payment, merge, or production activation occurred. Production shop endpoint remains absent (404).

The failed pre-fix shipping attempt retains a temporary sandbox stock reservation until its normal expiry; test inventory is fictitious and must not be used as live stock. Live tax readiness and real Boulevard stock remain launch requirements outside this email/Orders test.

## Boulevard tax correction and retail tax audit

December 1: Owner explicitly requested changing Boulevard to 7.5% and verifying online tax. In Areté location Manage > Details > Tax Rates (address 213 East Braxton Foushee Street, Carrboro NC 27510), Product Tax Rate was 7.75 and was changed to 7.50. After reload the persisted input still read 7.50. Service, Package, and Membership rates each remained 0.00. No historical payment, refund, or tax return was changed. Item-specific overrides have not yet been audited. Native Chrome screenshot was stale (business details), so do not present it as proof of the tax screen.

Stripe sandbox Tax Locations page currently loads without readable content; requested owner refresh. The existing integration enables automatic tax and uses the saved studio shipping location for pickup and destination shipping location for shipments. Sandbox registration needs verification (prior $0 tax does not establish correctness). Food still shares one Pantry setting; qualifying grocery/candy distinctions require product-level classification before launch. No blanket 7.5% website override was introduced.

## Hosted tax verification completed — December 1, 2026

Supersedes the earlier zero-tax and shared-food-category limitations above. Integrated Shipping review `774c3fb`, including all 14 owner-reviewed food categories. The Shipping chat obtained the owner's labels: caramels contain no flour; hot chocolate is powder mixed with milk. No repeat input is needed. Boulevard correction remains product rate only, 7.75% → 7.50%; other rates stayed zero.

Owner explicitly authorized sample inventory in preview #57. Netlify stores secrets without revealing their values, so no management credential was exposed, regenerated, or copied. A temporary, one-time internal fixture initializer (strict test mode + deploy-preview + exact PR57 origin + checkout flag) added twelve fictitious available units for each of the two eye patches, noodles, and red-box caramels. It preserved reservations, paid-order deductions, other counts, and a clearly labeled sample marker. Two dedicated guard/idempotence tests passed (247 checks). The initializer and its runtime hook were removed immediately after testing; sample stock remains only in `arete-retail-test`, never live stock or Boulevard.

Actual hosted Stripe checkout tests:

| Case | Merchandise | Discount | Shipping | Tax | Total | Result |
|---|---:|---:|---:|---:|---:|---|
| Carrboro pickup, eye patches | $13.99 | $0 | $0 | $1.05 | $15.04 | Paid sandbox order 1HIOQZBQ |
| Raleigh shipping, eye patches | $14.99 | $1.50 | $10.00 | $1.70 | $25.19 | Paid sandbox order XQKTDTWH |
| Carrboro pickup, noodles + no-flour caramels | $17.50 | $0 | $0 | $0.65 | $18.15 | Calculated at hosted checkout; returned without paying |
| Carrboro shipping, eight eye patches | $111.92 | $11.19 | Free | $7.55 | $108.28 | Calculated at hosted checkout; returned without paying |

Pickup used the studio's 7.5% rate even with New York billing. Raleigh shipping used Wake's 7.25% rate with Carrboro billing; tax included the $10 delivery fee and followed the merchandise discount. Mixed food tax matched $0.24 on $12 qualifying groceries (2%) plus $0.41 on $5.50 candy (7.5%). Free shipping was based on $100.73 merchandise after discount, before tax. This verifies representative grocery/candy and general merchandise paths; it is not a claim that every jurisdiction or product combination was individually tested.

Both paid sandbox orders appeared automatically in the private Orders page with exact $15.04/$25.19 totals and owner/receipt messages accepted by the email service. Prior delivery testing remains recorded above; no fresh provider-delivery claim was inferred from acceptance. Screenshots saved under `/tmp/arete-orders-preview/`: `pickup-tax-checkout.jpg`, `shipping-tax-checkout.jpg`, `food-tax-checkout.jpg`, `free-shipping-tax-checkout.jpg`, `tax-verified-orders.jpg`.

No real card was used, no real money moved, no label was purchased, no live setting was changed, and PR57 remains unmerged. Production tax registration/readiness is a separate launch check handled in the Shipping chat. Actual stock counts and final owner publishing approval remain required. Unpaid test sessions retain their sample-stock holds until Stripe confirms expiry normally. The preview's transient generic availability error cleared; safe runtime error-class logging was added without exposing upstream payloads or credentials.

## Live connection preparation — owner authorized, not activated

Owner asked to finish live payment/tax/email/Orders connections while she counts stock, explicitly removed packing as an additional launch task, and requires the final preview before anything goes live. Do not ask about packing again or publish/open checkout based on this setup authorization.

Owner specifically approved creation of shop-only live Stripe access and checkout-event endpoint, a Resend send-only key restricted to orders.floatarete.com, and separate live Orders/stock access codes, saved only in the existing shop's private Netlify Functions settings. Keep live SHOP_CHECKOUT_ENABLED, SHOP_EMAIL_ENABLED, and SHOP_ORDERS_ENABLED at 0 until final launch approval; keep source checkout/shipping closed. Test credentials and contexts must stay intact.

Owner also authorized a coordination message to Shipping chat (01a23299-a831-78c3-b7ea-ad1774d66be3). Message delivered: this Orders chat handles live connections; Shipping should leave Chrome/settings alone. No delegation or new chat was created.

Resend live-key form was checked: name Areté orders live (owner added a trailing period), Sending access, domain orders.floatarete.com. Clicking Add required account verification by code emailed to theteam@floatarete.com. Owner was asked to enter the code directly in the open browser and reply verified. As of this note, no new live email key has been captured or saved; do not assume creation completed.

Separate 43-character live Orders and stock codes are generated only in CUA memory, variables liveOrdersPrivateCode and liveStockPrivateCode. They are also masked in temporary local handoff tab liveAccessHandoff (tab 7), URL http://127.0.0.1:8877/private-orders-access.html. The static HTML file contains no codes; entered values exist only in the browser tab. Do not print or save either code to source, files, chat, logs, or screenshots with values revealed. They have NOT yet been saved to Netlify or activated.

Local-only connection checker scripts/verify-live-connections.mjs is running on 127.0.0.1:8879, exec session 60299. It accepts credentials through password fields, checks the approved live merchant account and 10%-once coupon with read-only requests, and can send one labeled prelaunch sample email to theteam@floatarete.com. It creates no payments or customer records and never saves credentials to disk. It must be stopped and its browser tab closed after verification. Script is excluded from publication by the existing build rules. New script syntax check passed; no live connection check has run yet.

Live Resend progress: owner entered the account verification code. Created restricted key `Areté orders live.` (ID c13dd9f5-4158-4351-9034-7970dc29dc64), Sending access, domain orders.floatarete.com. Captured its value only in CUA variable liveResendApiKey; no value in source/logs/chat/files. One labeled prelaunch sample receipt to theteam@floatarete.com was accepted by Resend through the local checker. This is acceptance, not yet independently confirmed delivery. The new key is NOT yet saved in Netlify.

Netlify native Chrome page again appears blank through automation after navigation. Requested owner open/refresh https://app.netlify.com/projects/arete-float-wellness/configuration/env and reply Netlify ready. No settings were mutated. An existing Netlify CLI config was discovered at ~/Library/Preferences/netlify/config.json; metadata check found it belongs to another account/team (not the authorized Nates Ideas team). No writes were attempted with that login; do not use it for shop changes. Do not extract browser cookies or bypass this access mismatch. Continue through the owner's signed-in Chrome session.

Latest live setup progress: exiting Chrome full-screen restored native UI controls; this resolved the blank/stale settings views. Netlify now has the restricted live Resend key, separate live Orders code, separate live stock code, live sender/reply/notification addresses, SHOP_MODE=live, SHOP_ORIGIN=https://floatarete.com, and STRIPE_EXPECTED_ACCOUNT=acct_1SZwIEJtELSmNZj3 in the Live app context only. Versions/test values preserved. SHOP_CHECKOUT_ENABLED, SHOP_EMAIL_ENABLED, SHOP_ORDERS_ENABLED all explicitly saved as 0 for Live. SHOP_TAX_READY is 0 until live tax setup is confirmed. No deploy or publishing occurred.

Live Stripe Tax head-office address was inspected and matches 213 E Braxton Foushee Street, Carrboro NC 27510; cancelled its edit dialog without changing it. Preset Services code was left unchanged because this merchant also serves Decor; shop products supply their own reviewed codes. Tax Locations displays obligation-monitoring data and omits the home jurisdiction, so an empty list is not proof of no registration. Opened Collect and file > Start collecting tax > North Carolina > I've already registered. Final summary is prepared in the original live Tax tab, not submitted; it shows the preset Services 0% preview, which does not override the shop's explicit merchandise codes. Requested specific owner approval for Stripe Tax Basic's 0.5% per registered-jurisdiction Checkout transaction (no recurring monthly fee), additional to payment fees. This usage-fee approval is pending. Do not click Start collecting before owner answers. Automatic filing/new government registration were not selected.

In a new native Chrome tab, prepared a restricted live Stripe key named FloatArete retail website live. Custom permissions chosen: Customers Write; Accounts Read; Checkout Sessions Write; Products Write; Prices Write; Shipping Rates Write; Coupons Read. Other resources remain None. Stripe Checkout permission group and its child reflect Write. Closed setup guide and Workbench overlays; filtering resources to Checkout Sessions made the Create key button visible. Initial click hit the obstructing Workbench (no key created), then the unobstructed click reached Stripe's identity verification. A Verification required box now asks for passkey (default) or email plus further verification. Owner asked to complete it and reply Stripe verified. No live payment key captured yet (CUA liveStripeApiKey is empty). On the next turn FIRST read taxChrome.getAXState with emit:false and redact output; do NOT call getApp while the one-time key screen might show a plaintext secret. Capture only into CUA memory; key must never enter source, files, logs, screenshots, or chat.

CUA helper setLiveSetting(setting,value) saves only Live context, supports both Live app and Value for the live app labels, and scopes the Edit action to the selected Netlify popup (nonsecret popups also have Copy value). Secrets never printed. Current helper state persists if CUA is not reset. Local checker session60299 remains running on8879; private code handoff remains tab7 with masked fields; no live payment was created.

Owner explicitly instructed that packing is her responsibility and must not remain an extra launch gate. The approved flat-rate fulfillment policy is therefore marked reviewed in the private shipping configuration. This does not claim that physical packing tests were performed. shipping.enabled and source checkoutEnabled remain false; no live activation occurred.

## Live connections completed — December 1, 2026

This section supersedes pending setup statements above. Owner approved Stripe Tax Basic's 0.5% usage fee. Existing North Carolina registration was added for immediate collection in the approved live account; registration `taxreg_1Ui1nrJtELSmNZj3dOXAK17c`. No automatic filing or new government registration service was selected. SHOP_TAX_READY is now 1 in Live only.

Created webhook `FloatArete retail live orders`, ID `we_1Ui1q3JtELSmNZj3vvICXdIC`, for https://floatarete.com/.netlify/functions/stripe-webhook with checkout.session.completed, checkout.session.async_payment_succeeded, and checkout.session.expired (2025-11-17.clover). It is explicitly Disabled until approved launch. Its signing secret is saved privately in Netlify Live only. Existing Decor webhook was preserved.

The first unused restricted payment key's one-time value was unavailable. Automatic review required explicit replacement permission; owner approved replacement and expiry of the unused original. Replacement `FloatArete retail website live connection` has the same seven restricted permissions documented above, is saved as Secret/Functions STRIPE_SECRET_KEY in Netlify Live only, and passed the local read-only account and coupon check. The original `FloatArete retail website live` ending Lo21 was expired and disappeared from the active list. No payment or customer record was created during live verification.

Created live coupon `pQDvgc6p`, Areté retail member 10%, 10% off one invoice only, no public promotion code. Saved SHOP_MEMBER_COUPON_ID and SHOP_MEMBER_CODE=ARETEMEMBER10 in Live; read-only checker confirmed the approved account and valid 10%-once discount.

Resend live sending key, live Orders/stock codes, sender, owner inbox, reply address, payment key, and webhook signing secret are saved privately in Netlify Live. Test/Versions values remain intact. The prelaunch email `01a23367-c781-734d-b5b1-a2fc9bddd540` shows Delivered; both tax-test orders' owner and receipt messages also show Delivered. Owner/reply address remains theteam@floatarete.com.

SHOP_CHECKOUT_ENABLED, SHOP_EMAIL_ENABLED, and SHOP_ORDERS_ENABLED remain 0 in Live. Source checkout and shipping remain disabled. PR57 was checked OPEN, draft, unmerged; public webhook still returns 404. No publication or real charge occurred. Owner stock count and explicit final launch approval remain outstanding.

Private live access codes are handed off in masked fields in the local private-access browser page, never source/logs/chat. The temporary connection checker was stopped and its tab closed; captured payment/email/webhook credential variables were cleared. Final hosted shop and private Orders previews remain available. Existing 245 passing tests and successful build cover unchanged application code; this completion changes documentation only.
