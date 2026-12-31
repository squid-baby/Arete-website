/* global React */
// The online shop: catalogue data, prices and stock labels, the bag and
// checkout, product cards, and the shop section of /retail.html.
// Loaded before retail-product-page.jsx and retail.jsx, which use what this
// file defines (scripts on one page share their top-level names).
const { useState, useEffect } = React;

// ---------- Retail collection ----------
// Jen approved Faire suggested prices as drafts where Boulevard has no match.
// A wholesale order's quantity is not current stock. Stock is checked manually;
// online purchases update the separate shop stock record as they are paid.
const RETAIL_CATALOG = JSON.parse(document.getElementById("retail-catalog-data")?.textContent || '{"checkoutEnabled":false,"products":[]}');
const retailMoney = (cents) => Number.isInteger(cents) && cents > 0
  ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100)
  : "Price coming soon";
const retailStockLabel = (variant, preview) => !preview && variant.stock > 0 ? "In stock" : variant.availability === "coming_soon" ? "Coming soon" : preview ? "Stock being checked" : "Out of stock";

const retailProductLabel = (product, variant, preview) => product.purchaseMode === "studio_only" ? "Available in studio only" : retailStockLabel(variant, preview);
function retailProductPrice(product, variant) {
  const price = (range, cents) => range ? range.map(retailMoney).join("–") : retailMoney(cents);
  const current = price(product.priceRangeCents, variant.priceCents);
  if (!product.regularRangeCents && !variant.regularPriceCents) return current;
  const regular = price(product.regularRangeCents, variant.regularPriceCents);
  return <span className="retail-prices">
    <s><span className="retail-sr">Regular price </span>{regular}</s>
    <strong><span className="retail-sr">Sale price </span>{current}</strong>
  </span>;
}

function RetailSaleNotice() {
  return <div className="retail-sale" role="note">
    <p><strong>30% off all retail through January 1.</strong>{" "}Online and in the studio. No code needed.</p>
    <p>Studio hours · December 31, <span>10 AM to noon</span> · <span>Closed January 1</span></p>
  </div>;
}

// Product pages (/shop/<slug>) carry this block; the shop page does not.
const RETAIL_PRODUCT_PAGE = JSON.parse(document.getElementById("retail-product-page")?.textContent || "null");
const STUDIO_PHONE = "919-636-9899";
const retailOptionSlug = (name) => name.toLowerCase().replace(/&/g, " and ").replace(/['\u2019]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
// A product's permanent address. A chosen option (a color, a size) is kept in ?option=.
const retailProductPath = (product, variant) => `/shop/${product.slug}${variant?.name && product.variants.length > 1 ? `?option=${retailOptionSlug(variant.name)}` : ""}`;
const retailOptionIndex = (product, search) => {
  const wanted = new URLSearchParams(search).get("option");
  const index = wanted ? product.variants.findIndex((variant) => variant.name && retailOptionSlug(variant.name) === retailOptionSlug(wanted)) : -1;
  return index < 0 ? 0 : index;
};

async function shopRequest(action, body, signal) {
  const response = await fetch(action === "checkout" ? "/.netlify/functions/shop-checkout" : `/.netlify/functions/shop?action=${action}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", cache: "no-store", body: JSON.stringify(body), signal,
  });
  let value;
  try { value = await response.json(); } catch { throw new Error("The shop connection is being prepared. Please try again shortly."); }
  if (!response.ok) throw new Error(value.error || "Please try again shortly.");
  return value;
}

function ShopPreparation({ fulfillment }) {
  return <p className="shop-preparation"><strong>Prepared within 3 business days.</strong>{" "}
    {fulfillment !== "shipping" && "For pickup, please wait for your pickup-ready email before visiting Areté. "}
    {fulfillment !== "pickup" && "Shipping transit time is additional."}
  </p>;
}

function ShopReturns() {
  return <details className="shop-returns">
    <summary>14-day returns</summary>
    <div className="shop-returns__copy">
      <p>Request a return within 14 days of delivery or pickup. Items must be unused and unopened.</p>
      <p>Perishable items are non-refundable. Opened personal-care items and worn accessories are not eligible for returns.</p>
      <p>You pay return postage unless an item arrives damaged or incorrect. We cover return postage in those cases.</p>
      <p>Email <a href="mailto:theteam@floatarete.com">theteam@floatarete.com</a> with your order reference before sending anything back.</p>
    </div>
  </details>;
}

function ProductCard({ product, onAdd, preview }) {
  const [variantIndex, setVariantIndex] = useState(0);
  const variant = product.variants[variantIndex];
  const href = retailProductPath(product, variant);
  return (
    <article className="shop-product">
      <a className="shop-product__image" href={href} aria-label={`View ${product.name}`}>
        <img src={variant.image} alt={`${product.name}${variant.name ? ` in ${variant.name}` : ""}`} loading="lazy" width="1000" height="1000" />
        <span className="shop-product__status">{retailProductLabel(product, variant, preview)}</span>
      </a>
      <div className="shop-product__body">
        <p className="shop-product__brand">{product.brand}</p>
        <h3><a href={href}>{product.name}</a></h3>
        {product.variants.length > 1 ? (
          <label className="shop-option">
            <span>Choose an option</span>
            <select value={variantIndex} onChange={(event) => setVariantIndex(Number(event.target.value))}>
              {product.variants.map((option, index) => <option key={option.id} value={index}>{option.name || "Original"}</option>)}
            </select>
          </label>
        ) : variant.name ? <p className="shop-product__option">{variant.name}</p> : null}
        <div className="shop-product__bottom">
          <p className={`shop-product__price ${variant.priceCents === null ? "shop-product__price--pending" : ""}`}>{retailProductPrice(product, variant)}</p>
          <a className="shop-product__details" href={href}>{product.purchaseMode === "studio_only" ? "See styles" : "View details"}</a>
        </div>
        {product.fulfillment === "pickup_only" && <p className="shop-product__fulfillment">Pickup only</p>}
        {product.fulfillment === "ground_only" && <p className="shop-product__fulfillment">Ships by USPS ground</p>}
        {product.purchaseMode === "studio_only" ? <p className="shop-product__studio">Purchase in studio · selection varies</p> : <button className="shop-add" disabled={!preview && !(variant.stock > 0)} onClick={() => onAdd(product, variantIndex)}>{preview ? "Try in bag" : variant.stock > 0 ? "Add to bag" : retailStockLabel(variant, preview)}</button>}
      </div>
    </article>
  );
}

function ShoppingBag({ catalog, bag, setBag, dialog }) {
  const [fulfillment, setFulfillment] = useState("pickup");
  const [codeInput, setCodeInput] = useState("");
  const [memberCode, setMemberCode] = useState("");
  const [quoteResult, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState("");
  const [address, setAddress] = useState({ name: "", street1: "", street2: "", city: "", state: "NC", zip: "", country: "US" });
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const attempt = React.useRef(null);
  const addressForm = React.useRef(null);
  const checkoutController = React.useRef(null);
  const allVariants = new Map(catalog.products.flatMap((product) => product.variants.map((variant) => [variant.id, { product, variant }])));
  const items = bag.filter((line) => allVariants.has(line.variantId) && allVariants.get(line.variantId).product.purchaseMode !== "studio_only");
  const pickupItems = items.filter((line) => allVariants.get(line.variantId).product.fulfillment === "pickup_only");
  const pickupOnly = pickupItems.length > 0;
  const groundOnly = items.some((line) => allVariants.get(line.variantId).product.fulfillment === "ground_only");
  useEffect(() => { if (pickupOnly) setFulfillment("pickup"); }, [pickupOnly]);
  const preview = !catalog.checkoutEnabled;
  const localSubtotal = items.reduce((sum, line) => sum + allVariants.get(line.variantId).variant.priceCents * line.quantity, 0);
  const regularSubtotal = items.reduce((sum, line) => {
    const { variant } = allVariants.get(line.variantId);
    return sum + (variant.regularPriceCents ?? variant.priceCents) * line.quantity;
  }, 0);
  const completeAddress = fulfillment === "shipping" && ["name", "street1", "city"].every((key) => address[key].trim()) && /^[A-Z]{2}$/.test(address.state) && /^[0-9]{5}(-[0-9]{4})?$/.test(address.zip) ? address : null;
  const destinationKey = completeAddress ? JSON.stringify(completeAddress) : "";
  const quoteKey = JSON.stringify([bag, fulfillment, memberCode, destinationKey, catalog.saleEndsAt]);
  const latest = quoteResult?.requestKey === quoteKey ? quoteResult : null;
  const pricesChanged = latest && (latest.saleEndsAt !== catalog.saleEndsAt || latest.subtotalCents !== localSubtotal);
  const quote = pricesChanged ? null : latest;
  const policy = catalog.shippingPolicy || RETAIL_CATALOG.shippingPolicy;
  const merchandiseCents = quote?.merchandiseCents ?? localSubtotal;
  const shippingCents = quote?.shippingCents ?? (fulfillment === "pickup" || merchandiseCents >= policy.freeShippingMinimumCents ? 0 : policy.flatRateCents);
  const totalBeforeTaxCents = quote?.totalBeforeTaxCents ?? merchandiseCents + shippingCents;

  useEffect(() => {
    const controller = new AbortController();
    setQuote(null); setQuoteError(""); setCheckoutError(""); attempt.current = null;
    if (bag.length) {
      shopRequest("quote", { items: bag, fulfillment, memberCode, ...(completeAddress ? { address: completeAddress } : {}) }, controller.signal)
        .then((value) => { if (!controller.signal.aborted) setQuote({ ...value, requestKey: quoteKey }); }).catch((error) => { if (error.name !== "AbortError") setQuoteError(error.message); });
    }
    return () => controller.abort();
  }, [bag, fulfillment, memberCode, catalog, destinationKey]);

  // A changed destination starts a new checkout attempt, even though the fee is flat.
  useEffect(() => {
    attempt.current = null;
    setCheckoutError("");
  }, [address]);

  useEffect(() => {
    const element = dialog.current;
    const abortCheckout = () => { checkoutController.current?.abort(); setCheckoutBusy(false); };
    element?.addEventListener("close", abortCheckout);
    return () => { element?.removeEventListener("close", abortCheckout); checkoutController.current?.abort(); };
  }, []);

  const changeQuantity = (id, amount) => setBag((current) => current.map((line) => line.variantId === id ? { ...line, quantity: Math.max(1, Math.min(20, line.quantity + amount)) } : line));
  const field = (key) => ({ value: address[key], disabled: checkoutBusy, onChange: (event) => setAddress((current) => ({ ...current, [key]: key === "state" ? event.target.value.toUpperCase() : event.target.value })) });

  async function checkout() {
    if (fulfillment === "shipping" && !addressForm.current?.reportValidity()) return;
    if (catalog.mode !== "test") window.areteJourney?.("retail_checkout");
    setCheckoutBusy(true); setCheckoutError("");
    const controller = new AbortController(); checkoutController.current = controller;
    attempt.current ||= window.crypto.randomUUID();
    try {
      const result = await shopRequest("checkout", { items: bag, fulfillment, memberCode, ...(fulfillment === "shipping" ? { address } : {}), expectedMerchandiseCents: merchandiseCents, attemptId: attempt.current }, controller.signal);
      if (controller.signal.aborted) return;
      if (!/^https:\/\/checkout\.stripe\.com\//.test(result.url || "")) throw new Error("Checkout is temporarily unavailable.");
      if (catalog.mode !== "test") window.areteJourney?.("retail_payment");
      window.location.assign(result.url);
    } catch (error) { if (error.name !== "AbortError") setCheckoutError(error.message); setCheckoutBusy(false); }
  }

  return <div className="shop-bag">
    <div className="shop-bag__header"><h2 id="shop-bag-title">Your bag</h2><button className="shop-bag__close" onClick={() => dialog.current.close()} aria-label="Close shopping bag" autoFocus>Close <span aria-hidden="true">×</span></button></div>
    {preview && <p className="shop-bag__preview">You’re trying a preview. No orders or payments are being taken yet.</p>}
    {catalog.mode === "test" && <p className="shop-bag__preview">Test checkout. No real payment will be taken.</p>}
    {!items.length ? <div className="shop-bag__empty"><p>Your bag is waiting for a little find.</p><button className="shop-add" onClick={() => dialog.current.close()}>Browse the collection</button></div> : <>
      <ul className="shop-bag__items">{items.map((line) => {
        const { product, variant } = allVariants.get(line.variantId);
        return <li key={line.variantId} className="shop-bag__item">
          <img src={variant.image} alt={`${product.name}${variant.name ? ` in ${variant.name}` : ""}`} width="96" height="96" />
          <div><h3>{product.name}</h3>{variant.name && <p>{variant.name}</p>}<p>{retailProductPrice(product, variant)}</p>
            <div className="shop-bag__item-actions"><div className="shop-quantity" role="group" aria-label={`Quantity for ${product.name}`}><button disabled={checkoutBusy || line.quantity <= 1} aria-label={`Decrease quantity of ${product.name}`} onClick={() => changeQuantity(line.variantId, -1)}>−</button><output aria-live="polite">{line.quantity}</output><button disabled={checkoutBusy || line.quantity >= (preview ? 20 : Math.min(20, variant.stock || 0))} aria-label={`Increase quantity of ${product.name}`} onClick={() => changeQuantity(line.variantId, 1)}>+</button></div><button className="shop-bag__remove" disabled={checkoutBusy} aria-label={`Remove ${product.name}`} onClick={() => setBag((current) => current.filter((item) => item.variantId !== line.variantId))}>Remove</button></div>
          </div>
        </li>;
      })}</ul>
      <fieldset className="shop-bag__delivery" disabled={checkoutBusy}><legend>How would you like your order?</legend>
        <label><input type="radio" name="shop-delivery" checked={fulfillment === "pickup"} onChange={() => setFulfillment("pickup")} /><span><strong>Pick up at Areté</strong><small>Free · Carrboro, NC</small></span></label>
        <label><input type="radio" name="shop-delivery" disabled={pickupOnly} checked={fulfillment === "shipping"} onChange={() => setFulfillment("shipping")} /><span><strong>Ship to me</strong><small>{retailMoney(policy.flatRateCents)} · Free on {retailMoney(policy.freeShippingMinimumCents)}+ after discounts</small></span></label>
      </fieldset>
      <ShopPreparation fulfillment={fulfillment} />
      {pickupOnly && <p className="shop-bag__pickup-note" role="note">{pickupItems.map((line) => allVariants.get(line.variantId).product.name).join(", ")} {pickupItems.length === 1 ? "is" : "are"} pickup only. This bag is set to free pickup. Remove pickup-only items if you’d like the other items shipped.</p>}
      {groundOnly && fulfillment === "shipping" && <p className="shop-bag__pickup-note" role="note">This bag ships by USPS ground because it contains hand sanitizer. Sanitizer cannot be shipped to APO, FPO or DPO addresses. Free pickup is also available.</p>}
      {fulfillment === "shipping" && <>
        <p className="shop-bag__shipping-note" role="status">{shippingCents === 0 ? "Your order qualifies for free shipping." : `Add ${retailMoney(Math.max(0, policy.freeShippingMinimumCents - merchandiseCents))} more after discounts for free shipping.`}<span>Standard USPS shipping within the United States. The {retailMoney(policy.freeShippingMinimumCents)} minimum is after discounts and before tax.</span></p>
        <form ref={addressForm} className="shop-address" onSubmit={(event) => event.preventDefault()}>
        <p>Where should we send your order?</p>
        <label>Full name<input autoComplete="shipping name" required maxLength="100" {...field("name")} /></label>
        <label>Street address<input autoComplete="shipping address-line1" required maxLength="150" {...field("street1")} /></label>
        <label>Apartment, suite, etc. (optional)<input autoComplete="shipping address-line2" maxLength="150" {...field("street2")} /></label>
        <div className="shop-address__row"><label>City<input autoComplete="shipping address-level2" required maxLength="100" {...field("city")} /></label><label>State<input autoComplete="shipping address-level1" required minLength="2" maxLength="2" pattern="[A-Z]{2}" {...field("state")} /></label><label>ZIP code<input autoComplete="shipping postal-code" inputMode="numeric" required pattern="[0-9]{5}(-[0-9]{4})?" maxLength="10" {...field("zip")} /></label></div>
        </form>
      </>}
      {!catalog.saleEndsAt && <form className="shop-code" onSubmit={(event) => { event.preventDefault(); setMemberCode(codeInput.trim()); }}><label htmlFor="shop-member-code">Have a discount code?</label><div><input id="shop-member-code" value={codeInput} disabled={checkoutBusy} onChange={(event) => setCodeInput(event.target.value)} maxLength="64" autoComplete="off" autoCapitalize="characters" /><button type="submit" disabled={!codeInput.trim() || checkoutBusy}>Apply</button></div>{memberCode && <button type="button" className="shop-code__remove" disabled={checkoutBusy} onClick={() => { setMemberCode(""); setCodeInput(""); }}>Remove code</button>}</form>}
      <div className="shop-bag__totals" aria-live="polite">
        <p><span>{catalog.saleEndsAt ? "Regular price" : "Items"}</span><strong>{retailMoney(regularSubtotal)}</strong></p>
        {catalog.saleEndsAt && <p className="shop-bag__discount"><span>30% off retail</span><strong>−{retailMoney(regularSubtotal - localSubtotal)}</strong></p>}
        {quote?.memberDiscount && <p className="shop-bag__discount"><span>Member discount · 10%</span><strong>−{retailMoney(quote.discountCents)}</strong></p>}<p><span>{fulfillment === "pickup" ? "Pickup" : "Shipping"}</span><strong>{shippingCents === 0 ? "Free" : retailMoney(shippingCents)}</strong></p><p className="shop-bag__total"><span>Before tax</span><strong>{retailMoney(totalBeforeTaxCents)}</strong></p><p className="shop-bag__tax-note">Tax is calculated at payment.</p></div>
      <ShopReturns />
      {pricesChanged && <p role="alert" className="shop-bag__error">Prices have changed. Please refresh the shop to review your new total.</p>}
      {quoteError && <p role="alert" className="shop-bag__error">{quoteError}</p>}{checkoutError && <p role="alert" className="shop-bag__error">{checkoutError}</p>}
      <button className="shop-add shop-bag__checkout" disabled={preview || checkoutBusy || !quote || Boolean(quoteError)} onClick={checkout}>{preview ? "Checkout opens soon" : checkoutBusy ? "Opening secure payment…" : catalog.mode === "test" ? "Try test payment" : "Continue to payment"}</button>
    </>}
  </div>;
}

// Catalogue with live stock, and the bag, shared by the shop and product pages.
function loadSavedBag() {
  try {
    const saved = JSON.parse(window.localStorage.getItem("arete-retail-bag-v1") || "[]");
    const known = new Set(RETAIL_CATALOG.products.filter((product) => product.purchaseMode !== "studio_only").flatMap((product) => product.variants.map((variant) => variant.id)));
    return Array.isArray(saved) ? saved.filter((line) => known.has(line?.variantId) && Number.isInteger(line.quantity) && line.quantity >= 1 && line.quantity <= 20).slice(0,25) : [];
  } catch { return []; }
}

function useRetailShop() {
  const [catalog, setCatalog] = useState(RETAIL_CATALOG);
  // False until live stock arrives, so a page never shows a guessed stock label.
  const [stockChecked, setStockChecked] = useState(false);
  const bagDialog = React.useRef(null);
  const [bagOpen, setBagOpen] = useState(false);
  const [bag, setBag] = useState(loadSavedBag);
  const preview = !catalog.checkoutEnabled;

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function refresh() {
      try {
        const response = await fetch("/.netlify/functions/shop?action=catalog", { cache: "no-store", credentials: "same-origin", signal: controller.signal });
        const value = response.ok && await response.json();
        if (!value?.products?.length || controller.signal.aborted) return;
        setCatalog(value);
        if (value.saleEndsAt) {
          // Use the shop clock, even if the customer's device is in another time zone.
          timer = setTimeout(() => {
            setCatalog(RETAIL_CATALOG);
            setStockChecked(false);
            refresh();
          }, value.saleEndsAt - value.serverTime);
        }
      } catch {
        // The saved catalogue has no live stock. Checkout still requires a fresh quote.
      } finally {
        if (!controller.signal.aborted) setStockChecked(true);
      }
    }
    refresh();
    const restore = event => { if (event.persisted) { clearTimeout(timer); refresh(); } };
    window.addEventListener("pageshow", restore);
    return () => { clearTimeout(timer); controller.abort(); window.removeEventListener("pageshow", restore); };
  }, []);
  useEffect(() => { try { window.localStorage.setItem("arete-retail-bag-v1", JSON.stringify(bag)); } catch {} }, [bag]);
  useEffect(() => { if (bagOpen && !bagDialog.current?.open) bagDialog.current?.showModal(); }, [bagOpen]);

  const addToBag = (product, index) => {
    if (product.purchaseMode === "studio_only") return;
    const variant = product.variants[index];
    if (!preview && !(variant.stock > 0)) return;
    setBag((current) => {
      const old = current.find((line) => line.variantId === variant.id);
      const maximum = preview ? 20 : Math.min(20, variant.stock);
      return old ? current.map((line) => line.variantId === variant.id ? { ...line, quantity: Math.min(maximum, line.quantity + 1) } : line) : [...current, { variantId: variant.id, quantity: 1 }];
    });
    if (!preview && catalog.mode !== "test") window.areteJourney?.("retail_bag");
    setBagOpen(true);
  };

  const bagCount = bag.reduce((sum, line) => sum + line.quantity, 0);
  const bagButton = <button className="shop-bag-button" onClick={() => {
    if (bagCount && !preview && catalog.mode !== "test") window.areteJourney?.("retail_bag");
    setBagOpen(true);
  }} aria-label={`View shopping bag, ${bagCount} items`}>Bag <span>{bagCount}</span></button>;
  const bagPanel = <dialog ref={bagDialog} className="shop-bag-dialog" aria-labelledby="shop-bag-title" onClose={() => setBagOpen(false)} onClick={(event) => { if (event.target === event.currentTarget) bagDialog.current.close(); }}><ShoppingBag catalog={catalog} bag={bag} setBag={setBag} dialog={bagDialog} /></dialog>;
  return { catalog, preview, stockChecked, bag, setBag, addToBag, bagButton, bagPanel };
}

function RetailShop({ shop }) {
  const { catalog, preview, setBag, addToBag, bagButton, bagPanel } = shop;
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");
  const [orderMessage, setOrderMessage] = useState("");
  const products = catalog.products;
  const shippingPolicy = catalog.shippingPolicy || RETAIL_CATALOG.shippingPolicy;
  const categories = ["All", ...new Set(products.map((product) => product.category))];
  const search = query.trim().toLocaleLowerCase();
  const results = products.filter((product) =>
    (category === "All" || product.category === category) &&
    `${product.name} ${product.brand} ${product.variants.map((variant) => variant.name).join(" ")}`.toLocaleLowerCase().includes(search)
  );

  useEffect(() => {
    const sessionId = new URLSearchParams(window.location.search).get("order");
    if (!sessionId) return;
    const controller = new AbortController();
    shopRequest("status", { sessionId }, controller.signal).then((result) => {
      if (result.paid) { setBag([]); setOrderMessage(`Thank you. Your payment of ${retailMoney(result.totalCents)} is confirmed. Order reference: ${result.reference}. We’ll prepare your order within 3 business days.${result.fulfillment === "pickup" ? " Please wait for your pickup-ready email before visiting Areté." : " Shipping transit time is additional."}`); }
      else setOrderMessage("Your payment is still being confirmed. Please check your payment receipt before trying again.");
    }).catch((error) => { if (error.name !== "AbortError") setOrderMessage("We couldn’t confirm your payment here. Please check your Stripe receipt or contact Areté before paying again."); });
    return () => controller.abort();
  }, []);

  return (
    <section className="retail-shop" id="shop" aria-labelledby="shop-title">
      <div className="retail-shop__intro">
        <div>
          <p className="retail-shop__eyebrow">{catalog.saleEndsAt ? "30% off all retail through January 1" : "The latest little finds"}</p>
          <h2 id="shop-title">Something for <em>your everyday.</em></h2>
          <p className="retail-shop__lede">Small rituals, good gifts, and a few things you didn't know you needed. A first look at our newest collection.</p>
        </div>
        <div className="retail-shop__delivery" aria-label="Planned delivery options">
          <p><strong>Pick up at Areté</strong><span>Free pickup in Carrboro</span></p>
          <p><strong>{retailMoney(shippingPolicy.flatRateCents)} USPS shipping</strong><span>Free on orders {retailMoney(shippingPolicy.freeShippingMinimumCents)} or more</span><span>After discounts, before tax</span></p>
        </div>
      </div>
      <holiday-pickup style={{ display: "block" }}></holiday-pickup>
      <div className="retail-shop__policies" id="shop-policies">
        <ShopPreparation />
        <ShopReturns />
      </div>
      {catalog.mode === "test" && <div className="retail-shop__notice" role="note"><strong>Test checkout.</strong> No real payments are being taken.</div>}
      {orderMessage && <div className="retail-shop__notice" role="status">{orderMessage}</div>}
      <div className="retail-shop__bag-row">{bagButton}</div>
      <div className="retail-shop__toolbar">
        <div className="retail-shop__filters" aria-label="Filter products by category">
          {categories.map((name) => <button key={name} aria-pressed={category === name} onClick={() => setCategory(name)}>{name}</button>)}
        </div>
        <label className="retail-shop__search">
          <span>Search the collection</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Try a product or brand" />
        </label>
      </div>
      <p className="retail-shop__count" aria-live="polite" aria-atomic="true">{results.length} {results.length === 1 ? "find" : "finds"}</p>
      <div className="retail-shop__grid">
        {results.map((product) => <ProductCard key={product.id} product={product} onAdd={addToBag} preview={preview} />)}
      </div>
      {results.length === 0 && <div className="retail-shop__empty"><p>No finds match that search.</p><button onClick={() => { setQuery(""); setCategory("All"); }}>Show the whole collection</button></div>}
      {bagPanel}
    </section>
  );
}
