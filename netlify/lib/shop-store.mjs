// The shop's private storage (Netlify Blobs), opened fresh for every action.
//
// Netlify gives each function call a short-lived storage pass. getStore()
// copies the pass when the store is made, so a store kept between calls stops
// working when its pass expires ("Failed to decode token: Token expired").
// Functions stay warm for a long time (the staff page asks every 20 seconds),
// so the shop must never keep a store. This wrapper looks like a store, but
// makes a new one, with the current pass, for each action. Making a store does
// no network call, so this costs nothing.
import { getStore } from "@netlify/blobs";

export function freshStore(options, make = getStore) {
  return new Proxy({}, {
    get(_, action) {
      // Not a store action: "then" (checked by await) and symbols (checked by
      // console.log and similar) must not open a store.
      if (action === "then" || typeof action === "symbol") return undefined;
      const store = make(options);
      const value = store[action];
      return typeof value === "function" ? value.bind(store) : value;
    },
  });
}
