# Inventory dashboard handoff

## Status
Built. The staff dashboard is at **/admin** (Orders and Products tabs). It replaces the old private orders page (`/orders.html` now forwards to `/admin`) and the preserved local prototype. Do not restore the prototype.

- How it works and where the code is: [../SITE-GUIDE.md](../SITE-GUIDE.md) (code map and "The shop").
- How agents (Codex, Claude) use the same jobs: [../SHOP-AGENT-GUIDE.md](../SHOP-AGENT-GUIDE.md).

## Decisions Jen made (December 2026)
- One staff password and a 12-hour session. The orders area uses the same sign-in.
- Autosave, no Save button. Stock and order steps are live at once. Product edits go live 2 quiet minutes after the last edit; the status strip shows the countdown, and Undo takes back a waiting edit.
- Product edits are saved to retail.html on GitHub by the server, and Netlify rebuilds (about 1 minute).
- Boulevard's count is the true count. Online = Boulevard count − 1. Jen can choose "sell the last one online too" per option. This replaces the earlier "new listing = one sellable unit" idea: a new listing shows 0 online until its Boulevard count is sent.
- Agents send Boulevard counts after each Faire order. Online sales are ticked "Entered in Boulevard" on the order card (or with `mark_sale_entered_in_boulevard`), which lowers the saved count so the online count stays right.
- Delete means archive (`shop-archive.json`), and only with Jen's yes.
- Boulevard has no API. Agents use computer use there and the shop tools here.

## Netlify settings it needs
| Setting | What it is |
| --- | --- |
| `SHOP_STAFF_PASSWORD` | The staff password, 8 characters or more. Changing it signs everyone out. |
| `SHOP_ADMIN_KEY` | Already set. Signs the staff sessions (32+ characters). |
| `SHOP_AGENT_KEY` | The key for Codex and Claude, 32+ random characters. |
| `SHOP_GITHUB_TOKEN` | Fine-grained GitHub token, "Contents: read and write" on squid-baby/Arete-website only. Without it, product edits wait and the status strip says they are not live yet. |
| `SHOP_ORDERS_ENABLED` | Already set to `1`. |

The old `SHOP_ORDERS_KEY` is no longer used. The old `?action=inventory` count route (with `SHOP_ADMIN_KEY`) still works; retire it once nothing calls it.
