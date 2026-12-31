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

## Weekly business reports

- The existing 60-day plan, checks, history, and meeting notes use the same record and calculation rules. The added reports store dated aggregates in that record. Missing figures remain blank. Verified zeros are shown as zero. A rolling total requires all four Monday–Sunday weeks.
- Boulevard Sales summary supplies service and retail sales excluding tax, processing fees, and new and recurring membership sales. Service sales exclude services redeemed with vouchers. Business summary supplies appointment counts, new and returning clients, and staff utilization. Membership event summary supplies week-end active memberships and membership events. Activations and all appointments have different definitions from Nathan’s evaluation metrics.
- Use the reconciled bank or bookkeeping records for bills paid, balance and owner funding. For payroll paid, use the weekly cash amount from the payroll provider or reconciled ledger. Enter the payroll amount as a detail of expenses and avoid counting it again in bills if the ledger already includes it. Enter bills, balance, and owner funding in the weekly numbers sheet. Import verified payroll paid with the finance report. Compare payment processors and books before adding another revenue source so a sale counted in Boulevard cannot appear twice.
- GA4 totals use the primary site host in the Eastern time zone. Marketing attribution uses GA4’s default session channels and tracked key events. Booking handoffs and actual completed Boulevard bookings are separate measures.
- Newsletter reporting measures campaign sends during the week. Response rates are unique opens or clicks per campaign send, weighted by sends. The report date shows when the campaign results were checked. Campaign responses can continue to accrue after collection.
- Instagram figures come from account-level Insights in Meta Business Suite or Instagram’s professional dashboard. Use the same timezone, date range, and reporting view each week. Keep views and weekly reach separate. Weekly reach counts unique accounts and cannot be added across weeks.
- Comparisons use the prior calendar week. Counts and money use relative percent change. Rates use percentage points. A verified prior zero is shown as “From zero” for a changed count or amount. Green and red show direction for metrics with a clear favorable movement. For context-dependent metrics the comparison remains neutral.
- Log the date an email went out, an Instagram post was shared, or a promotion started. The traffic comparison covers that day and the following two days, against the same weekdays the week before. It requires figures for all three days in each comparison period. Concurrent marketing activity is flagged.
- If the link used a unique `utm_campaign` tag, log that exact tag. Weekly collection asks GA4 for daily sitewide sessions and for daily sessions matching those registered tags. Tagged sessions are reported as visits. A sitewide traffic increase is a timing signal and can reflect multiple activities. Log the campaign by the collection week to include the tag in the automatic report.

### Website visits, appointments and shopping

- Service views and Book clicks use only the named public service routes and their known alternate addresses. A person can view a service or click Book more than once. The prior-week comparison uses the same routes.
- The appointment path starts when someone clicks an appointment link. Continuing records that they proceeded past the booking note to Boulevard. Browsing the cart, gift cards, memberships and packages does not count as starting an appointment.
- Booking buttons by service tracks the 60-minute float, the standard contrast appointment, and Sauna + Red Light. The weekly row counts button taps separately from people in the ordered steps. Only the marked buttons count, including repeated links for the same appointment. The intro appointments and red light on its own have separate links and stay out of these rows.
- The automatic website report matches Boulevard checkout and confirmation events to the expected item name. Sauna + Red Light requires both items in the event. These are matched online confirmations, not all appointments in Boulevard. A zero at a Boulevard step requires a verified event of that kind for the exact offer that week. If the source is missing or the path cannot be matched, the dashboard shows a dash. The new buttons do not backfill past weeks.
- The online shop path counts people who had items in a shopping bag, continued toward payment and were sent to Stripe. Checkout history compares eight completed weeks, with separate loss counts and rates before starting checkout and before reaching Stripe. The first week, starting December 28, 2026, is partial because tracking went live December 30. The shop's existing payment and order records supply actual sales.
- Open Referral or AI Assistants under marketing attribution for the hostname, visit count and engaged visits. Referral sources can include a return from a booking or email tool. AI assistant traffic counts recognized link visits. The report cannot identify the prompt a visitor entered.
- Instagram Views use the Instagram part of Meta’s Results report when Meta shows a combined total for cross-posts. Link clicks and profile link taps use their own labels. Keep weekly reach as a unique count from Meta.
- Funnel counts use Google Analytics' closed sequence with up to 30 minutes between steps. Reported drop-off is an observed difference between sequential steps. Some visits cannot be matched because they are outside the window or have no tracking.
- Boulevard sends its existing `purchase` conversion to the Areté property. The dashboard accepts it for appointments only when Google sees Boulevard’s `location_id` marker and the person had already gone through the tracked website booking path. Google’s “Boulevard booking location” event dimension exposes the marker. Count confirmation only when the matched signal arrives. If multiple URLs for a service have separate booking-user counts, show the total as missing unless a distinct-person count for that service can be verified.
- The website sends step names and public page paths. It leaves checkout tokens, contact details and payment details out of new tracking events. The private dashboard saves aggregates only.

### Import approved totals

Call the owners tool `import_weekly_report` with the Monday date, `source`, and its aggregate `values`. `get_dashboard` lists the supported fields for each source. Omit unknown figures. Use whole cents for dollars and use basis points for percentages (one basis point is one hundredth of a percentage point). Use `asOf` for the reporting date when known. GA4 may include default channel totals. The optional `evaluation` field can also fill blank legacy finance numbers from the approved Boulevard or bookkeeping totals. It leaves all previously saved numbers intact.

Verified uploads can be previewed by setting `OWNERS_PREVIEW_REPORT_FILE` to the path of a private file outside the website directory. The file is an array of `import_weekly_report` requests, or an object with a `reports` array and optional `activities` and `record` fields. A private snapshot in `record` can supply the existing dashboard history. The local preview keeps the data in memory and uses the local preview password. Never add the export or these totals to a pull request.

### Automatic collection

Automatic collection starts Wednesday morning Eastern for the previous Monday–Sunday week. It retries missing or failed collections through Sunday and skips sources already collected. A failed run leaves previously verified figures available. Previews never run live collection.

| Private setting | How it is used |
| --- | --- |
| `OWNERS_WEEKLY_COLLECTION` | Set to `1` in production after the owners approve collection. |
| `OWNERS_EMAILOCTOPUS_KEY` | EmailOctopus API v1 key for reading campaign reports. The collector requests campaign summaries and never requests recipient activity. |
| `OWNERS_EMAILOCTOPUS_LISTS` | Comma-separated IDs of the approved Areté newsletter lists. Campaigns sent to more than one of these lists are counted once. |

Website traffic is collected by the Areté GitHub workflow on the live site. Google issues short-lived credentials only to that workflow on the main branch. The reporting account has Viewer access to property 542930883, with cost and revenue metrics restricted. The live function fetches totals for the FloatArete hostname and writes only the completed week’s Analytics report. To check or retry collection, open the Owners dashboard website traffic workflow under GitHub Actions and run it from main. The workflow logs show completion without exposing the report. Confirm the first collected week against Analytics.

Set the newsletter credentials in Netlify’s private production function settings. Keep Boulevard and bank imports on the verified export path until the appropriate private reporting connection is confirmed. Boulevard has a native Schedule option on its reports. Direct dashboard collection through its reporting API requires an installed app with reporting access. Approve delivery and verify the exported date range before enabling a recurring Boulevard import.

## Connect an agent
- Address: `https://floatarete.com/.netlify/functions/owners-mcp`
- Header: `Authorization: Bearer <OWNERS_AGENT_KEY>`. Optional: `X-Agent-Name: codex` or `claude`.

## Settings in Netlify
| Setting | What it is |
| --- | --- |
| `OWNERS_PASSWORD` | The page's password, 8 characters or more. A new password signs everyone out. |
| `OWNERS_AGENT_KEY` | The agents' key, 32 characters or more. |

The staff password and the shop's agent key do not open this page.
