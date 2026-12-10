// The shop's storage must use the current storage pass for every action,
// because Netlify's pass expires while a function stays warm.
import test from "node:test";
import assert from "node:assert/strict";
import { freshStore } from "../netlify/lib/shop-store.mjs";

// A fake getStore: each store remembers the pass that was current when it was
// made, the same way @netlify/blobs does.
function fakeBlobs() {
  const fake = { pass: "pass-1", made: 0 };
  fake.make = (options) => {
    fake.made++;
    const pass = fake.pass;
    return {
      options,
      async getWithMetadata(key) {
        if (pass !== fake.pass) throw new Error("Failed to decode token: Token expired");
        return { data: { key, pass }, etag: "1" };
      },
    };
  };
  return fake;
}

test("each storage action uses the current pass, so an expired pass is never reused", async () => {
  const fake = fakeBlobs();
  const store = freshStore({ name: "arete-retail-live", consistency: "strong" }, fake.make);
  assert.equal((await store.getWithMetadata("inventory")).data.pass, "pass-1");
  fake.pass = "pass-2"; // An hour later, the platform gives a new pass.
  assert.equal((await store.getWithMetadata("inventory")).data.pass, "pass-2");
  assert.equal(fake.made, 2);
});

test("a store kept the old way fails after the pass changes (the bug this prevents)", async () => {
  const fake = fakeBlobs();
  const kept = fake.make({ name: "arete-retail-live" });
  fake.pass = "pass-2";
  await assert.rejects(kept.getWithMetadata("inventory"), /Token expired/);
});

test("the store settings are passed through, and await or logging opens no store", async () => {
  const fake = fakeBlobs();
  const store = freshStore({ name: "arete-retail-test", consistency: "strong" }, fake.make);
  assert.equal(store.options.name, "arete-retail-test");
  assert.equal(store.options.consistency, "strong");
  const made = fake.made;
  assert.equal(await Promise.resolve({ store }).then((x) => x.store.then), undefined);
  assert.equal(store[Symbol.toStringTag], undefined);
  assert.equal(fake.made, made);
});
