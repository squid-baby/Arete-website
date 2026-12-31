import { ownersRuntime } from "../lib/owners-runtime.mjs";
import { collectOwnersWeek } from "../lib/owners-collect.mjs";

export default async function handler(request, context) {
  const { owners, env } = await ownersRuntime(context);
  await collectOwnersWeek({ owners, env });
  return new Response(null, { status: 204 });
}

// Wednesday through Sunday at 9 or 10 a.m. Eastern. Successful sources are
// skipped on the retry days. GA4 has two full days to finish processing.
export const config = { schedule: "0 14 * * 0,3-6" };
