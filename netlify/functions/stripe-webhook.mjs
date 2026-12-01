import { shopRuntime } from "../lib/shop-runtime.mjs";
import { json } from "../lib/shop-service.mjs";

export default async function handler(request, context) {
  try { return await (await shopRuntime(context)).webhook(request); }
  catch { return json({ error: "Please retry delivery" }, 500); }
}
