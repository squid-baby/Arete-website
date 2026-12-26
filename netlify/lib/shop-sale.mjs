// Both dates fall in Eastern Standard Time. Publication gates the actual start.
const startsAt = Date.parse("2026-12-26T00:00:00-05:00");
export const saleEndsAt = Date.parse("2027-01-02T00:00:00-05:00");
const salePrice = cents => Math.round(cents * 70 / 100);

// Only the retail storefront uses this view. Never edit the shared catalogue,
// which also serves staff and stays in memory between requests.
export function retailPrices(catalog, now) {
  if (now < startsAt || now >= saleEndsAt || catalog.saleEndsAt) return catalog;
  return {
    ...catalog, saleEndsAt,
    products: catalog.products.map(product => ({
      ...product,
      ...(product.priceRangeCents && {
        regularRangeCents: product.priceRangeCents,
        priceRangeCents: product.priceRangeCents.map(salePrice),
      }),
      variants: product.variants.map(option => Number.isInteger(option.priceCents)
        ? { ...option, regularPriceCents: option.priceCents, priceCents: salePrice(option.priceCents) }
        : option),
    })),
  };
}
