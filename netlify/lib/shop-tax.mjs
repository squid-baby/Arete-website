import { ShopError } from "./shop-core.mjs";

// Exact food categories from Stripe's published tax-code list. These describe
// products; tax rates and registered jurisdictions are still handled by Stripe.
const FOOD_CODES = new Set([
  "txcd_40040000", // Food for Non-Immediate Consumption
  "txcd_40010001", // Pasta
  "txcd_40040003", // Cocoa Mix
  "txcd_41054001", // Powdered Drink Mixes - To Be Mixed with Milk
  "txcd_40100001", // Candy
  "txcd_40100002", // Candy (Contains Flour)
]);

export function productTaxCode(product, configuration = {}) {
  if (product.category !== "Pantry") return "txcd_99999999";
  const reviewed = configuration.products?.[product.id];
  if (reviewed?.verified !== true || !FOOD_CODES.has(reviewed.code)) {
    throw new ShopError("Online ordering for this item is not ready yet. Please check back soon.", 503);
  }
  return reviewed.code;
}
