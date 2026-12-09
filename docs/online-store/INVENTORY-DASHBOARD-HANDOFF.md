# Inventory dashboard handoff

## Status and purpose
The dashboard is a preserved local prototype, not an implemented part of this change. This change consolidates the project instructions, documents the intended dashboard and prevents local helper files from being published. It does not alter stock, prices, orders or the live website.

Build a private staff interface for the existing FloatArete catalogue, inventory and orders. Do not introduce a separate stock system. Read AGENTS.md and docs/SITE-GUIDE.md first, refresh current source, and check the deployed /admin route before assuming it is absent.

## Preserved prototype
The original prototype remains on Jen's computer, outside this repository, in the former Online Store folder's private-archive-2026-12-09/online-store-original directory. No private archive is included in GitHub. A remote-only agent cannot read those local files; do not claim to have inspected or tested them without access.

Prototype files: admin.html, admin.js, admin.css, netlify/functions/shop-admin.mjs, netlify/lib/shop-admin.mjs, tests/shop-admin.test.mjs and docs/ADMIN-DASHBOARD.md. The draft also depended on older shop core, orders, runtime, service and tax changes. Reconcile each needed change with current code; never replace current shop modules or catalogue with archived versions.

## Intended behavior
- Staff sign-in, sign-out and expiring secure sessions. The prototype proposed a unique Functions-only SHOP_STAFF_PASSWORD and sessions signed with the existing SHOP_ADMIN_KEY. Verify current authentication and environment settings before adopting that approach. Never put secret values in GitHub or browser storage.
- Individual and bulk physical studio counts using the existing inventory record and concurrency/version protections. Preserve the one-unit buffer, active holds, reservations and paid-order deductions. Show the resulting online quantity clearly.
- Product editing and creation through the existing managed catalogue, preserving existing IDs, SKUs, slugs, tax and shipping records. Routine supported changes should not need a site rebuild. New listings receive one sellable online unit unless Jen specifies otherwise; never reset existing listings' stock.
- Existing paid-order review and pickup/shipping status updates. Keep the existing email and payment systems and prevent duplicate notifications or deductions.
- Enforce Dandarah studio-only, incense matches pickup-only and PAUME antibacterial gel/mist ground-shipping-only rules on the server as well as in the interface. Preserve all other product restrictions.

## Implementation and review
Start with a short scoped plan against the current source. Prepare a desktop and phone preview using isolated sample data. Validate authentication failures, unauthorized access, product edits, stock conflicts and protected restrictions without changing live inventory or sending customer messages. Any further payment or message tests must use an explicitly authorized isolated test environment.

Run node --test and the build after the final changes. Open a separate review request for the dashboard, state which features are tested and which still need setup, and show Princessa the preview before publication. The passing consolidation checks do not prove the dashboard works. Publishing the dashboard is not authorized by the request to share this handoff.

## Other preserved work
Older arrival-date estimates and availability sorting remain separate drafts awaiting Jen's decision. Do not restore their old catalogue data: later product removals, prices and stock decisions supersede it. Older gift-card wording changes are retained as history and are already reflected in newer source.
