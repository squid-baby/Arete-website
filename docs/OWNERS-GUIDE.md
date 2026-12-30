# Owners' weekly round-up

A private page for Areté's two owners at floatarete.com/owners. It keeps each week's numbers, the to-dos and the round-up notes. Codex and Claude use the same tools through the agent door.

**This repository is public.** Never write a real amount, a target or a goal in the code, a document, a test or a pull request. They belong only on the page, which keeps them in private storage.

## What the numbers mean
- Weeks run Monday to Sunday. Money in the tools is in cents.
- **Money to keep** = new money in − sales tax and tips − sold for later.
- **Left over** = money to keep − bills paid.
- "Sold for later" is gift cards, packages and account credit. Areté still owes those visits, so that money is set aside.
- An empty number means "not entered". It is never counted as zero. A week counts toward a 30-day period only when the week is over and it has all four numbers that Left over needs.
- A week that crosses the border of a 30-day period is shared between the periods by its days.

## The weekly round-up, step by step
1. Read the page: `get_dashboard`.
2. In Boulevard, open the Sales Summary for the week, Monday to Sunday. Export it, or copy the page.
3. Give the text to `read_boulevard_report`. Show the owner the numbers and every warning. It saves nothing.
4. When the owner agrees, save with `save_week_numbers`. Ask for the numbers Boulevard does not give, such as bills paid.
5. Say what changed from the week before, which to-dos were finished, and which are late.
6. In the meeting, save the notes with `save_round_up` and the next steps with `add_todos`.
7. Set `finished: true` only when an owner says that the round-up is finished.

Do not guess a number. Do not enter guest names.

## Connect an agent
- Address: `https://floatarete.com/.netlify/functions/owners-mcp`
- Header: `Authorization: Bearer <OWNERS_AGENT_KEY>`. Optional: `X-Agent-Name: codex` or `claude`.

## Settings in Netlify
| Setting | What it is |
| --- | --- |
| `OWNERS_PASSWORD` | The page's password, 8 characters or more. A new password signs everyone out. |
| `OWNERS_AGENT_KEY` | The agents' key, 32 characters or more. |

The staff password and the shop's agent key do not open this page.
