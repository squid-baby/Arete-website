import { saleEndsAt } from "../lib/shop-sale.mjs";
import { shopRuntime } from "../lib/shop-runtime.mjs";

// Midnight in Carrboro is 05:00 UTC. Retry for late or in-flight sessions.
export default async function handler(request, context) {
  const elapsed = Date.now() - saleEndsAt;
  if (elapsed < 0 || elapsed >= 32 * 60_000) return;
  await (await shopRuntime(context)).closeSaleCheckouts();
}

export const config = { schedule: "0-31 5 2 1 *" };
