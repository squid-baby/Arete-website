# Private Orders and email preview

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
