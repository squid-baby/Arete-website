// What both owners functions share: settings and the private storage.
import { readFile } from "node:fs/promises";
import { shopEnvironment } from "./shop-core.mjs";
import { freshStore } from "./shop-store.mjs";
import { ownersTools } from "./owners-tools.mjs";

let runtime;
export async function ownersRuntime(platformContext) {
  if (!runtime) {
    const env = shopEnvironment(process.env, platformContext);
    // Previews of an update never read or change the real numbers.
    const store = freshStore({ name: `arete-owners-${env.CONTEXT === "production" ? "live" : "test"}`, consistency: "strong" });
    runtime = { env, owners: ownersTools({ store, guide: await readFile("docs/OWNERS-GUIDE.md", "utf8") }) };
  }
  return runtime;
}
