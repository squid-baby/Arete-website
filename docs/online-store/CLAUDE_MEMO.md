# Online store context

The online store is part of the FloatArete website, not a separate website project. Work from the repository root. Follow ../../AGENTS.md and ../SITE-GUIDE.md.

## Identity and shared data
- Website: https://floatarete.com ; repository: squid-baby/Arete-website ; existing Netlify project: arete-float-wellness.
- Storefront: /retail.html#shop ; product pages: /shop/<slug>.
- The shared source catalogue is in retail.html. The live catalogue endpoint is /.netlify/functions/shop?action=catalog. It adds live stock to the source; product names, prices and photos come only from retail.html. Product edits saved on /admin or by agents wait about 3 minutes before they reach retail.html: check `publish_status` before you hand-edit a product.
- Preserve existing product and variant IDs, SKUs, slugs, restrictions, tax, shipping and orders. Stock lives only in the inventory record: a source edit does not change it. Use the shop tools in [../SHOP-AGENT-GUIDE.md](../SHOP-AGENT-GUIDE.md).

## Retail operating context
- Boulevard's count is the true count. Online count = Boulevard count − 1 (1 in Boulevard shows 0 online; 3 shows 2), minus active checkouts and paid online sales not yet entered in Boulevard. Only Jen can choose "sell the last one online too". A new listing shows 0 online until its Boulevard count is sent with `set_stock`. Verify the resulting online count.
- Dandarah remains visible but in-studio only. Incense matches are pickup only. PAUME antibacterial gel and mist use ground shipping only. Preserve other existing restrictions.
- Verify Faire orders against existing products and approved pricing. Wholesale quantities do not establish physical inventory. Enter stock or sales in Boulevard only when staff ask for that job (for example, a Faire order to receive). Website work alone does not authorize Boulevard changes, purchase orders or supplier orders.
- The staff dashboard is /admin (orders, products, stock). Agents use the same tools through the MCP door. The older dashboard draft preserved during consolidation is replaced by /admin; do not restore it.

## Documentation and unfinished work
Keep technical architecture in ../SITE-GUIDE.md. Treat ../SHOP-HANDOFF.md as setup history and verify it against current code and production.

On December 9, 2026, older dashboard and arrival-date drafts were preserved outside the repository pending Jen's decision. Do not reapply an old catalogue snapshot: it contains products and prices superseded by later updates. Private operational notes and archived reports are intentionally kept outside this repository.

For the inventory dashboard plan and prototype limitations, read [INVENTORY-DASHBOARD-HANDOFF.md](INVENTORY-DASHBOARD-HANDOFF.md).
