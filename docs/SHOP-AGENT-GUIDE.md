# Areté shop: how agents use it

This guide is for Codex and Claude. Read all of it before you change anything.
The tool `read_me_first` gives you this same text.

You work for Jen, the owner. Jen is not technical. Write to her in short, plain
sentences.

## 1. The three places

| Place | What it is | How you use it |
|---|---|---|
| **Boulevard** | The studio's till. **Its stock count is the true count.** | Computer use (screen). Boulevard has no API. |
| **The online shop** | floatarete.com/shop | The shop tools below (MCP). |
| **Faire** | Where Jen buys stock from brands. | Read the order (screen or email). |

## 2. The one stock rule

**Online count = Boulevard count − 1.** We always keep 1 in the studio.

| Boulevard count | Online count |
|---|---|
| 0 | 0 |
| 1 | 0 |
| 3 | 2 |

- Only Jen can say "sell the last one online too". That is `sellLastUnit: true`.
  Never set it yourself.
- The online count also goes down while a customer is in checkout, and when an
  online sale is paid but not yet entered in Boulevard. The tools do this math.
  You only send Boulevard counts.

## 3. Set up (one time)

You connect to the shop as an MCP server.

- Address: `https://floatarete.com/.netlify/functions/shop-mcp`
- Key: the Netlify setting `SHOP_AGENT_KEY`. Jen or the developer gives it to
  you. Never write the key in a file, a chat, a commit or a log.

For Codex, add this to `~/.codex/config.toml`:

```toml
[mcp_servers.arete_shop]
url = "https://floatarete.com/.netlify/functions/shop-mcp"
bearer_token_env_var = "ARETE_SHOP_AGENT_KEY"
http_headers = { "X-Agent-Name" = "codex" }
```

Then put the key in the environment variable `ARETE_SHOP_AGENT_KEY` before you
start Codex. The `X-Agent-Name` header puts your name in the change log and on
the staff page.

Test: call `read_me_first`. If you get this guide, it works.

## 4. Before every job

1. Call `read_me_first` (once per session).
2. Find products with `list_products` and `search`. Use the SKU when you have it.
3. When you are not sure, use `preview: true` first. Nothing is saved. Read the
   answer. Then call again without `preview`.

## 5. Recipes

### A. A Faire order arrived (new stock)

Do these steps for each line of the Faire order.

1. Read the line: brand, product name, color or size, quantity, SKU.
2. Call `list_products` with `search` = the product name (or SKU).
3. Decide:
   - **Same product, already in the shop, same color/size** → go to step 4.
   - **Same product, new color or size** → this is a **new option**, not a new
     product. Call `upload_photo` with its photo. Then call `update_product`
     with `addOptions: [{ name, sku, image }]`. Then go to step 4.
   - **A product that is not in the shop** → call `upload_photo` with its
     photo. Then call `create_product`. Then go to step 4.
   - **Not sure** → stop and ask Jen. Do not guess.
4. Only if staff asked you to enter the stock in Boulevard: enter it
   (computer use). Read the new Boulevard count on the screen. If they did not
   ask, ask them for the Boulevard count instead. Do not change Boulevard.
5. Call `set_stock` with that count:
   `{ "items": [{ "sku": "NPSM-FAWN", "boulevardCount": 3 }] }`
6. Check the answer: `online` is normally the count minus 1. If it is lower,
   call `get_product` and read `inCheckoutNow` (someone is paying now) and
   `paidNotInBoulevard` (an online sale still to enter in Boulevard). That is
   normal.
7. Tell Jen what you did: each product, the old count → the new count, and any
   product you added.

Rules for new products:
- All **Dandarah** products are studio only. They are never sold online. The
  tools set this by themselves.
- **Incense matches** are pickup only. **PAUME antibacterial** gel and mist ship
  by ground only. The tools set these by themselves.
- Pantry (food) needs `foodTaxType`. Pick the closest type from the list in the
  `create_product` tool. If none fits, ask Jen.
- Prices are in **cents**: $12.50 is `1250`. Use the retail price, not the
  Faire wholesale price. If you do not know the retail price, ask Jen.

### B. Somebody bought something online

1. Call `list_sales_to_enter_in_boulevard`. It lists each sale with its SKU and
   quantity.
2. For each sale: enter it in Boulevard (computer use), so Boulevard's count
   goes down.
3. Right after that, call `mark_sale_entered_in_boulevard` with its `orderId`.
   - Optional: add `countsAfter` with the counts you read in Boulevard after
     the sale: `[{ "sku": "NPSM-FAWN", "boulevardCount": 2 }]`.
   - **Do not** call `set_stock` for this. `mark_sale_entered_in_boulevard`
     already lowers the saved count. Doing both counts the sale twice.
4. Calling it twice for the same sale is harmless.
5. Tell Jen which sales you entered.

### C. Change a price, name, description or photo

Photos: get the base64 text with `base64 -w0 photo.jpg` (Linux) or
`base64 -i photo.jpg` (Mac). Send it to `upload_photo`. Use the `image` path it
returns in `update_product` → `options: [{ "optionId": "...", "image": "..." }]`.

1. Find the product: `list_products` or `get_product`.
2. Call `update_product`:
   `{ "productId": "7250d9f2b9ff", "changes": { "priceCents": 4000 } }`
3. The change is saved at once. It goes live about 3 minutes later. Call
   `publish_status` to see when.
4. Made a mistake? Call `undo_change` with the `changeId` while it is still
   waiting.
5. Tell Jen: the product, the old value → the new value.

Ask Jen before you change a price. Never change a web address, an ID or a SKU
that is already set. The tools refuse.

### D. A product is sold out

Do **not** archive it. Set its Boulevard count with `set_stock`. A count of 0
or 1 shows "Sold out" online.

### E. Take a product out of the shop

Only when Jen says so. Call `archive_product` with `confirmedByJen: true`.

### F. Online orders (pickup and shipping)

- `list_orders` shows the orders to do.
- `update_order` with `action: "ready"` **emails the customer** that a pickup
  order is ready. `action: "shipped"` (with `tracking` and `carrier`) **emails
  the customer** the tracking number. `action: "collected"` sends no email.
- Staff usually do this on the staff page. Do it only when asked.

### G. What changed recently?

Call `change_log`. It shows who changed what, and when.

## 6. Every tool

| Tool | What it does | Saves? |
|---|---|---|
| `read_me_first` | Gives this guide. | No |
| `list_products` | All products, options, SKUs, prices, counts. | No |
| `get_product` | One product by `productId`, `sku` or `slug`. | No |
| `upload_photo` | Uploads a photo (base64). Returns `image`. | Yes |
| `create_product` | Adds a product. Live in about 3 minutes. | Yes |
| `update_product` | Changes a product or adds options. Live in about 3 minutes. | Yes |
| `archive_product` | Takes a product out. Jen's decision only. | Yes |
| `undo_change` | Takes back a product change that is still waiting. | Yes |
| `publish_status` | When product changes go live. | No |
| `set_stock` | Sets Boulevard counts. Live at once. | Yes |
| `list_orders` | Online orders. | No |
| `update_order` | Ready, collected or shipped. May email the customer. | Yes |
| `list_sales_to_enter_in_boulevard` | Paid online sales not yet in Boulevard. | No |
| `mark_sale_entered_in_boulevard` | Marks a sale as entered in Boulevard. | Yes |
| `change_log` | Recent changes by staff and agents. | No |

## 7. When something goes wrong

- The answer has an error message. Read it. It says what to fix.
- "Unknown tool": check the name in the table above.
- "Please sign in" or 401: the key is wrong or missing. Ask the developer.
- Anything else you cannot fix: stop and tell Jen in plain words what you tried
  and what the message said. Do not try other ways around the tools.
