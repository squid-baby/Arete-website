// The numbers the owners page keeps for each week: one list, used by the
// page, the agent tools, the report reader and the sums.
//
// This repository is public. Amounts, targets and the names of goals are never
// written here: they are saved by the owners and live in private storage.
//
// from: "boulevard" numbers can be read out of a Boulevard report;
//       "you" numbers are typed in.
// Money is saved in cents.
export const METRICS = [
  { key: "newMoney", group: "money", kind: "money", from: "boulevard", label: "New money in", hint: "Card, cash and other new payments. Not gift cards, credit or vouchers." },
  { key: "soldAhead", group: "money", kind: "money", from: "boulevard", label: "Sold for later", hint: "Gift cards, packages and credit sold. Areté still owes these visits." },
  { key: "taxTips", group: "money", kind: "money", from: "boulevard", label: "Sales tax and tips", hint: "Money that belongs to the state and the team." },
  { key: "redeemed", group: "money", kind: "money", from: "boulevard", label: "Paid with gift cards or vouchers", hint: "Visits used up from earlier sales. No new money." },
  { key: "bills", group: "money", kind: "money", from: "you", label: "Bills paid", hint: "Everything that left the bank for the studio, with debt payments. Leave out tips and sales tax." },
  { key: "ownerMoney", group: "money", kind: "money", from: "you", label: "Money added by owners", hint: "Personal money or a credit line put into the studio. Enter 0 if none." },
  { key: "bank", group: "money", kind: "money", from: "you", label: "Bank balance at week end", hint: "The studio account on Sunday." },
  { key: "paidVisits", group: "guests", kind: "count", from: "you", label: "Paid visits", hint: "Finished visits that a guest paid for." },
  { key: "firstTimers", group: "guests", kind: "count", from: "you", label: "First-time guests", hint: "" },
  { key: "offerVisits", group: "guests", kind: "count", from: "you", label: "Test-offer visits", hint: "Finished visits at the test price." },
  { key: "fullPriceReturns", group: "guests", kind: "count", from: "you", label: "Came back at full price", hint: "Test-offer guests who came back at the usual price." },
  { key: "newMembers", group: "guests", kind: "count", from: "you", label: "New memberships", hint: "" },
  { key: "offerSlots", group: "actions", kind: "count", from: "you", label: "Test-offer times opened", hint: "Quiet times you put on the booking page at the test price." },
  { key: "outreach", group: "actions", kind: "count", from: "you", label: "Posts and emails sent", hint: "" },
];
export const METRIC = Object.fromEntries(METRICS.map((m) => [m.key, m]));
