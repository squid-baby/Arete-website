# Online store context

The online store is part of the FloatArete website, not a separate website project. Work from the repository root. Follow ../../AGENTS.md and ../SITE-GUIDE.md.

## Identity and shared data
- Website: https://floatarete.com ; repository: squid-baby/Arete-website ; existing Netlify project: arete-float-wellness.
- Storefront: /retail.html#shop ; product pages: /shop/<slug>.
- The shared source catalogue is in retail.html. The live catalogue endpoint is /.netlify/functions/shop?action=catalog. Managed records may override source values. Check effective live data before editing products.
- Preserve existing product and variant IDs, SKUs, slugs, restrictions, tax, shipping and orders. Use the existing inventory service; a source edit alone does not update live stock.

## Retail operating context
- Initialize each new listing to one sellable online unit unless Jen specifies otherwise. Do not reset existing stock. Use the existing reviewed raw-count workflow, which applies the one-unit buffer, active holds and paid-order deductions; verify the resulting public count.
- Dandarah remains visible but in-studio only. Incense matches are pickup only. PAUME antibacterial gel and mist use ground shipping only. Preserve other existing restrictions.
- Verify Faire orders against existing products and approved pricing. Wholesale quantities do not establish physical inventory. Website work does not authorize Boulevard changes, purchase orders, receiving inventory or supplier orders.
- Check the deployed admin dashboard before relying on it. A separate older dashboard draft was preserved during consolidation; its presence in an archive does not mean it is deployed.

## Documentation and unfinished work
Keep technical architecture in ../SITE-GUIDE.md. Treat ../SHOP-HANDOFF.md as setup history and verify it against current code and production.

On December 9, 2026, older dashboard and arrival-date drafts were preserved outside the repository pending Jen's decision. Do not reapply an old catalogue snapshot: it contains products and prices superseded by later updates. Private operational notes and archived reports are intentionally kept outside this repository.

For the inventory dashboard plan and prototype limitations, read [INVENTORY-DASHBOARD-HANDOFF.md](INVENTORY-DASHBOARD-HANDOFF.md).
