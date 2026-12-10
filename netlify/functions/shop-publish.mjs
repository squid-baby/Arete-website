// Runs every minute on the live site. Sends product edits that have waited two
// quiet minutes to GitHub, so the site rebuilds with them. See shop-drafts.mjs.
import { adminRuntime } from "../lib/shop-runtime.mjs";

export default async function handler(request, context) {
  const admin = await adminRuntime(context);
  const result = await admin.drafts.publishDue();
  if (result.published) console.log("Shop edits sent to GitHub:", result.commit);
  else if (result.reason !== "Nothing is due.") console.log("Shop edits not sent:", result.reason);
}

export const config = { schedule: "* * * * *" };
