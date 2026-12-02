/* global React */
const { useState, useEffect } = React;

// ---------- Icons ----------
const IconMenu = ({ size = 20 }) =>
<svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.2">
    <path d="M3 6h14M3 10h14M3 14h14" strokeLinecap="round" />
  </svg>;

const IconArrow = ({ size = 14 }) =>
<svg width={size} height={size} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.2">
    <path d="M1 7h12M8 2l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;

const IconStar = ({ size = 10 }) =>
<svg width={size} height={size} viewBox="0 0 10 10" fill="currentColor">
    <path d="M5 0 L6 4 L10 5 L6 6 L5 10 L4 6 L0 5 L4 4 Z" />
  </svg>;

// ---------- Top nav (matches Massage page) ----------
const GIFTCARDS_URL = "https://aretefloattank.floathelm.com/store/giftcards";
const DECOR_URL = "https://decorbyarete.com";
function TopNav({ mobile }) {
  const [menuOpen, setMenuOpen] = React.useState(false);
  return (
    <header className={`nav ${mobile ? "nav--mobile" : ""}`}>
      <div className="nav__inner">
        <a className="nav__brand" href="/" aria-label="Back to Areté home">
          <img src="assets/arete-logo.png?v=2" alt="Areté Elemental Wellness" style={{ width: "120px" }} />
        </a>
        {mobile ?
        <button className="nav__menu" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(v => !v)}><IconMenu /></button> :
        <nav className="nav__links">
            <div className="nav__dropdown">
              <a href="#" className="nav__dropdown-trigger">
                Services
                <svg className="nav__dropdown-caret" width="9" height="9" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                  <path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </a>
              <div className="nav__dropdown-menu" role="menu">
                <a href="float.html" role="menuitem">Float</a>
                <a href="sauna.html" role="menuitem">Sauna</a>
                <a href="red_light.html" role="menuitem">Red Light Therapy</a>
                <a href="halotherapy.html" role="menuitem">Halotherapy</a>
                <a href="/contrast-therapy" role="menuitem">Contrast Therapy</a>
                <a href="/massage" role="menuitem">Massage</a>

              </div>
            </div>
            <a href="memberships.html">Memberships</a>
            <a href="packages.html">Packages</a>
            <a href="about.html">About</a>
            <a href="faq.html">FAQ</a>
            <details className="nav__dropdown nav__retail">
              <summary className="nav__dropdown-trigger">Shop</summary>
              <div className="nav__dropdown-menu">
                <a href="/retail.html">Shop Areté Retail</a>
                <a href="/gift-cards.html">Gift Cards</a>
                <a href="/thorne-supplements.html">Thorne Supplements</a>
              </div>
            </details>

            <a href={DECOR_URL} target="_blank" rel="noopener noreferrer">Decor</a>
            <a href="https://aretefloattank.floathelm.com/booking" target="_blank" rel="noopener noreferrer" className="nav__cta" style={{ backgroundColor: "rgb(13, 27, 62)" }}>Book Now</a>
          </nav>
        }
      </div>
      {mobile && (
        <div className={`nav__mobile-drawer ${menuOpen ? "is-open" : ""}`}>
          <span className="nav__mobile-group-label">Services</span>
          <a className="nav__mobile-sub" href="float.html">Float</a>
          <a className="nav__mobile-sub" href="sauna.html">Sauna</a>
          <a className="nav__mobile-sub" href="red_light.html">Red Light Therapy</a>
          <a className="nav__mobile-sub" href="halotherapy.html">Halotherapy</a>
          <a className="nav__mobile-sub" href="/contrast-therapy">Contrast Therapy</a>
          <a className="nav__mobile-sub" href="/massage">Massage</a>

          <a href="memberships.html">Memberships</a>
          <a href="packages.html">Packages</a>
          <a href="about.html">About</a>
          <a href="faq.html">FAQ</a>
          <details className="nav__mobile-retail nav__retail">
            <summary>Shop</summary>
            <a className="nav__mobile-sub" href="/retail.html">Shop Areté Retail</a>
            <a className="nav__mobile-sub" href="/gift-cards.html">Gift Cards</a>
            <a className="nav__mobile-sub" href="/thorne-supplements.html">Thorne Supplements</a>
          </details>

          <a href={DECOR_URL} target="_blank" rel="noopener noreferrer">Decor</a>
          <a href="https://aretefloattank.floathelm.com/booking" target="_blank" rel="noopener noreferrer" className="nav__mobile-cta">Book Now</a>
        </div>
      )}
    </header>);
}

// ---------- Hero ----------
function Hero({ mobile }) {
  return (
    <section className={`hero retail-hero retail-hero--no-image ${mobile ? "hero--mobile" : ""}`}>
      <div className="hero__text">
        <div className="hero__eyebrow">
          <span className="hero__eyebrow-line" />
          <span>The Retail Room · Carrboro, NC</span>
        </div>
        <h1 className="hero__title">
          <span className="hero__line" style={{ animationDelay: "0s", color: "rgb(13, 27, 62)" }}>Little things,</span>
          <span className="hero__line" style={{ animationDelay: "0.15s" }}>chosen with care.</span>
        </h1>
        <p className="hero__lede">
          A small shop tucked inside Areté with home goods, apothecary, skincare, books, cards, and gifts. We try to bring in things that feel a little less everywhere, though sometimes a good find is simply a good find.
        </p>
        <div className="hero__cta-row">
          <a href="#shop" className="btn btn--primary">
            <span>BROWSE THE COLLECTION</span>
          </a>
          <a href="#categories" className="btn btn--ghost">What you'll find</a>
        </div>
        <div className="hero__meta">
          <span><IconStar /> Generally Tue-Sun · Check ahead for retail browsing</span>
          <span className="hero__meta-dot">·</span>
          <span>213 E Braxton Foushee St</span>
        </div>
      </div>
      <figure className="retail-hero__photo">
        <img src="assets/retail/retail-room-wide.jpg" alt="The Areté retail room with product shelves, plants, a front counter, and warm wood floors" />
      </figure>
    </section>);
}

// ---------- Retail collection ----------
// Jen approved Faire suggested prices as drafts where Boulevard has no match.
// A wholesale order's quantity is not current stock. Stock is checked manually;
// online purchases update the separate shop stock record as they are paid.
const RETAIL_CATALOG = JSON.parse(document.getElementById("retail-catalog-data")?.textContent || '{"checkoutEnabled":false,"products":[]}');
const retailMoney = (cents) => Number.isInteger(cents) && cents > 0
  ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100)
  : "Price coming soon";
const retailStockLabel = (variant, preview) => !preview && variant.stock > 0 ? "In stock" : variant.availability === "coming_soon" ? "Coming soon" : preview ? "Stock being checked" : "Sold out";

const retailProductLabel = (product, variant, preview) => product.purchaseMode === "studio_only" ? "Available in studio only" : retailStockLabel(variant, preview);
const retailProductPrice = (product, variant) => product.priceRangeCents
  ? `${retailMoney(product.priceRangeCents[0])}–${retailMoney(product.priceRangeCents[1])}` : retailMoney(variant.priceCents);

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

function ProductCard({ product, onOpen, onAdd, preview }) {
  const [variantIndex, setVariantIndex] = useState(0);
  const variant = product.variants[variantIndex];
  return (
    <article className="shop-product">
      <button className="shop-product__image" onClick={() => onOpen(product, variantIndex)} aria-label={`View ${product.name}`}>
        <img src={variant.image} alt={`${product.name}${variant.name ? ` in ${variant.name}` : ""}`} loading="lazy" width="1000" height="1000" />
        <span className="shop-product__status">{retailProductLabel(product, variant, preview)}</span>
      </button>
      <div className="shop-product__body">
        <p className="shop-product__brand">{product.brand}</p>
        <h3><button onClick={() => onOpen(product, variantIndex)}>{product.name}</button></h3>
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
          <button className="shop-product__details" onClick={() => onOpen(product, variantIndex)}>{product.purchaseMode === "studio_only" ? "See styles" : "View details"}</button>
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
  const completeAddress = fulfillment === "shipping" && ["name", "street1", "city"].every((key) => address[key].trim()) && /^[A-Z]{2}$/.test(address.state) && /^[0-9]{5}(-[0-9]{4})?$/.test(address.zip) ? address : null;
  const destinationKey = completeAddress ? JSON.stringify(completeAddress) : "";
  const quoteKey = JSON.stringify([bag, fulfillment, memberCode, destinationKey]);
  const quote = quoteResult?.requestKey === quoteKey ? quoteResult : null;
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
    setCheckoutBusy(true); setCheckoutError("");
    const controller = new AbortController(); checkoutController.current = controller;
    attempt.current ||= window.crypto.randomUUID();
    try {
      const result = await shopRequest("checkout", { items: bag, fulfillment, memberCode, ...(fulfillment === "shipping" ? { address } : {}), attemptId: attempt.current }, controller.signal);
      if (controller.signal.aborted) return;
      if (!/^https:\/\/checkout\.stripe\.com\//.test(result.url || "")) throw new Error("Checkout is temporarily unavailable.");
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
          <div><h3>{product.name}</h3>{variant.name && <p>{variant.name}</p>}<p>{retailMoney(variant.priceCents)}</p>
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
      <form className="shop-code" onSubmit={(event) => { event.preventDefault(); setMemberCode(codeInput.trim()); }}><label htmlFor="shop-member-code">Have a discount code?</label><div><input id="shop-member-code" value={codeInput} disabled={checkoutBusy} onChange={(event) => setCodeInput(event.target.value)} maxLength="64" autoComplete="off" autoCapitalize="characters" /><button type="submit" disabled={!codeInput.trim() || checkoutBusy}>Apply</button></div>{memberCode && <button type="button" className="shop-code__remove" disabled={checkoutBusy} onClick={() => { setMemberCode(""); setCodeInput(""); }}>Remove code</button>}</form>
      <div className="shop-bag__totals" aria-live="polite"><p><span>Items</span><strong>{retailMoney(quote?.subtotalCents ?? localSubtotal)}</strong></p>{quote?.memberDiscount && <p className="shop-bag__discount"><span>Member discount · 10%</span><strong>−{retailMoney(quote.discountCents)}</strong></p>}<p><span>{fulfillment === "pickup" ? "Pickup" : "Shipping"}</span><strong>{shippingCents === 0 ? "Free" : retailMoney(shippingCents)}</strong></p><p className="shop-bag__total"><span>Before tax</span><strong>{retailMoney(totalBeforeTaxCents)}</strong></p><p className="shop-bag__tax-note">Tax is calculated at payment.</p></div>
      <ShopReturns />
      {quoteError && <p role="alert" className="shop-bag__error">{quoteError}</p>}{checkoutError && <p role="alert" className="shop-bag__error">{checkoutError}</p>}
      <button className="shop-add shop-bag__checkout" disabled={preview || checkoutBusy || !quote || Boolean(quoteError)} onClick={checkout}>{preview ? "Checkout opens soon" : checkoutBusy ? "Opening secure payment…" : catalog.mode === "test" ? "Try test payment" : "Continue to payment"}</button>
    </>}
  </div>;
}

function RetailShop() {
  const [catalog, setCatalog] = useState(RETAIL_CATALOG);
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(null);
  const dialog = React.useRef(null);
  const bagDialog = React.useRef(null);
  const [bagOpen, setBagOpen] = useState(false);
  const [bag, setBag] = useState(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem("arete-retail-bag-v1") || "[]");
      const known = new Set(RETAIL_CATALOG.products.filter((product) => product.purchaseMode !== "studio_only").flatMap((product) => product.variants.map((variant) => variant.id)));
      return Array.isArray(saved) ? saved.filter((line) => known.has(line?.variantId) && Number.isInteger(line.quantity) && line.quantity >= 1 && line.quantity <= 20).slice(0,25) : [];
    } catch { return []; }
  });
  const [orderMessage, setOrderMessage] = useState("");
  const products = catalog.products;
  const shippingPolicy = catalog.shippingPolicy || RETAIL_CATALOG.shippingPolicy;
  const preview = !catalog.checkoutEnabled;
  const categories = ["All", ...new Set(products.map((product) => product.category))];
  const search = query.trim().toLocaleLowerCase();
  const results = products.filter((product) =>
    (category === "All" || product.category === category) &&
    `${product.name} ${product.brand} ${product.variants.map((variant) => variant.name).join(" ")}`.toLocaleLowerCase().includes(search)
  );
  const openProduct = (product, index) => setSelected({ product, index, photoIndex: 0 });

  useEffect(() => {
    if (selected && !dialog.current?.open) dialog.current?.showModal();
  }, [selected]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/.netlify/functions/shop?action=catalog", { cache: "no-store", credentials: "same-origin", signal: controller.signal }).then((response) => response.ok ? response.json() : null).then((value) => { if (value?.products?.length) setCatalog(value); }).catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => { try { window.localStorage.setItem("arete-retail-bag-v1", JSON.stringify(bag)); } catch {} }, [bag]);
  useEffect(() => { if (bagOpen && !bagDialog.current?.open) bagDialog.current?.showModal(); }, [bagOpen]);
  useEffect(() => {
    const sessionId = new URLSearchParams(window.location.search).get("order");
    if (!sessionId) return;
    const controller = new AbortController();
    shopRequest("status", { sessionId }, controller.signal).then((result) => {
      if (result.paid) { setBag([]); setOrderMessage(`Thank you. Your payment is confirmed. Order reference: ${result.reference}. We’ll prepare your order within 3 business days.${result.fulfillment === "pickup" ? " Please wait for your pickup-ready email before visiting Areté." : " Shipping transit time is additional."}`); }
      else setOrderMessage("Your payment is still being confirmed. Please check your payment receipt before trying again.");
    }).catch((error) => { if (error.name !== "AbortError") setOrderMessage("We couldn’t confirm your payment here. Please check your Stripe receipt or contact Areté before paying again."); });
    return () => controller.abort();
  }, []);

  const addToBag = (product, index) => {
    if (product.purchaseMode === "studio_only") return;
    const variant = product.variants[index];
    if (!preview && !(variant.stock > 0)) return;
    setBag((current) => {
      const old = current.find((line) => line.variantId === variant.id);
      const maximum = preview ? 20 : Math.min(20, variant.stock);
      return old ? current.map((line) => line.variantId === variant.id ? { ...line, quantity: Math.min(maximum, line.quantity + 1) } : line) : [...current, { variantId: variant.id, quantity: 1 }];
    });
    if (dialog.current?.open) dialog.current.close();
    setBagOpen(true);
  };

  const option = selected?.product.variants[selected.index];
  const photos = selected?.product.images?.length ? selected.product.images : option ? [{ src: option.image, alt: `${selected.product.name}${option.name ? ` in ${option.name}` : ""}` }] : [];
  const photo = photos[selected?.photoIndex || 0] || photos[0];
  return (
    <section className="retail-shop" id="shop" aria-labelledby="shop-title">
      <div className="retail-shop__intro">
        <div>
          <p className="retail-shop__eyebrow">The latest little finds</p>
          <h2 id="shop-title">Something for <em>your everyday.</em></h2>
          <p className="retail-shop__lede">Small rituals, good gifts, and a few things you didn't know you needed. A first look at our newest collection.</p>
        </div>
        <div className="retail-shop__delivery" aria-label="Planned delivery options">
          <p><strong>Pick up at Areté</strong><span>Free pickup in Carrboro</span></p>
          <p><strong>{retailMoney(shippingPolicy.flatRateCents)} USPS shipping</strong><span>Free on orders {retailMoney(shippingPolicy.freeShippingMinimumCents)} or more</span><span>After discounts, before tax</span></p>
        </div>
      </div>
      <div className="retail-shop__policies" id="shop-policies">
        <ShopPreparation />
        <ShopReturns />
      </div>
      {preview && <div className="retail-shop__notice" role="note"><strong>A first look at the collection.</strong> These are preview prices. Try the bag while we get online ordering ready.</div>}
      {catalog.mode === "test" && <div className="retail-shop__notice" role="note"><strong>Test checkout.</strong> No real payments are being taken.</div>}
      {orderMessage && <div className="retail-shop__notice" role="status">{orderMessage}</div>}
      <div className="retail-shop__bag-row"><button className="shop-bag-button" onClick={() => setBagOpen(true)} aria-label={`View shopping bag, ${bag.reduce((sum, line) => sum + line.quantity, 0)} items`}>Bag <span>{bag.reduce((sum, line) => sum + line.quantity, 0)}</span></button></div>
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
        {results.map((product) => <ProductCard key={product.id} product={product} onOpen={openProduct} onAdd={addToBag} preview={preview} />)}
      </div>
      {results.length === 0 && <div className="retail-shop__empty"><p>No finds match that search.</p><button onClick={() => { setQuery(""); setCategory("All"); }}>Show the whole collection</button></div>}
      <dialog ref={dialog} className="shop-dialog" aria-labelledby="shop-product-title" onClose={() => setSelected(null)} onClick={(event) => { if (event.target === event.currentTarget) dialog.current.close(); }}>
        {selected && <div className="shop-dialog__inner">
          <button className="shop-dialog__close" aria-label="Close product details" onClick={() => dialog.current.close()} autoFocus>Close <span aria-hidden="true">×</span></button>
          <div className="shop-dialog__photo"><img src={photo.src} alt={photo.alt} width="1000" height="1000" />
            {photos.length > 1 && <p className="shop-gallery__caption">{photo.alt}</p>}
            {photos.length > 1 && <div className="shop-gallery" aria-label="Product photos">{photos.map((image, index) => <button key={`${image.src}-${index}`} aria-label={`Show photo: ${image.alt}`} aria-pressed={(selected.photoIndex || 0) === index} onClick={() => setSelected({ ...selected, photoIndex: index })}><img src={image.src} alt={image.alt} width="100" height="100" loading="lazy" /></button>)}</div>}
          </div>
          <div className="shop-dialog__content">
            <p className="shop-product__brand">{selected.product.brand}</p>
            <h2 id="shop-product-title">{selected.product.name}</h2>
            <p className="shop-dialog__price">{retailProductPrice(selected.product, option)}</p>
            {selected.product.variants.length > 1 ? <label className="shop-option"><span>Choose an option</span><select value={selected.index} onChange={(event) => setSelected({ ...selected, index: Number(event.target.value), photoIndex: 0 })}>{selected.product.variants.map((variant, index) => <option key={variant.id} value={index}>{variant.name || "Original"}</option>)}</select></label> : option.name ? <p>{option.name}</p> : null}
            <p className="shop-dialog__availability">{retailProductLabel(selected.product, option, preview)}{selected.product.fulfillment === "pickup_only" ? " · Pickup only" : selected.product.fulfillment === "ground_only" ? " · Ships by USPS ground" : ""}</p>
            {selected.product.purchaseMode !== "studio_only" && <button className="shop-add" disabled={!preview && !(option.stock > 0)} onClick={() => addToBag(selected.product, selected.index)}>{preview ? "Try in bag" : option.stock > 0 ? "Add to bag" : retailStockLabel(option, preview)}</button>}
            <div className="shop-dialog__description">{selected.product.description.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}</div>
            {selected.product.purchaseMode !== "studio_only" && <p className="shop-dialog__sku">Product code: {option.sku}</p>}
          </div>
        </div>}
      </dialog>
      <dialog ref={bagDialog} className="shop-bag-dialog" aria-labelledby="shop-bag-title" onClose={() => setBagOpen(false)} onClick={(event) => { if (event.target === event.currentTarget) bagDialog.current.close(); }}><ShoppingBag catalog={catalog} bag={bag} setBag={setBag} dialog={bagDialog} /></dialog>
    </section>
  );
}

// ---------- Curator note ----------
function Curator({ mobile }) {
  return (
    <section className={`curator ${mobile ? "curator--mobile" : ""}`}>
      <div className="curator__inner">
        <div>
          <span className="curator__kicker">A note from Jen</span>
          <h2>A small shop with <em>a point of view.</em></h2>
          <p>
            Retail at Areté is not super serious, but it is considered. I pick things that feel useful, beautiful, funny, comforting, or just a little different from what you see everywhere else.
          </p>
          <p>
            I usually try to stay away from items you can grab on Amazon, but I am not precious about it. If something is good, it is good. The shelves change often, so the shop always has a little bit of a treasure-hunt feeling.
          </p>
          <div className="curator__sig">Jen, founder &amp; owner</div>
        </div>
      </div>
    </section>);

}

// ---------- Categories ----------
function Categories({ mobile }) {
  const cats = [
  { t: "Home & Linens", d: "Tea towels, ceramics, candles, and small things that make a room feel more like yours." },
  { t: "Apothecary", d: "Soaps, balms, bath soaks, room sprays, and easy little add-ons for home." },
  { t: "Skincare", d: "A rotating mix of products Jen has tried, liked, researched, or is currently excited about." },
  { t: "Curiosities", d: "Books, cards, jewelry, paper goods, and the odds and ends that make retail fun." }];

  return (
    <section className={`cats ${mobile ? "cats--mobile" : ""}`} id="categories">
      <div className="cats__head">
        <span className="cats__kicker">What you'll find</span>
        <h2>A little bit of <em>this and that.</em></h2>
      </div>
      <div className="cats__grid">
        {cats.map((c, i) =>
        <div key={i} className="cat">
            <span className="cat__num">{`0${i + 1}`}</span>
            <h4>{c.t}</h4>
            <p>{c.d}</p>
          </div>
        )}
      </div>
    </section>);

}

// ---------- Final CTA ----------
function FinalCTA({ mobile }) {
  return (
    <section className={`final retail-final ${mobile ? "final--mobile" : ""}`} id="visit">
      <div className="final__orb" />
      <h2>Come browse<br /><em>what is in. 
        </em></h2>
      <p className="retail-final__copy">
        Because the studio opens around the day's appointments, a quick call or message is the best way to make sure someone is here if you are coming just to shop. We are at 213 E Braxton Foushee Street in Carrboro, the building with the warm windows.
      </p>
      <a href="#visit" className="btn btn--primary btn--lg">
        <span>Plan a visit</span>
        <IconArrow />
      </a>
      <div className="final__meta">
        213 E Braxton Foushee St · Carrboro, NC · 919-636-9899
      </div>
    </section>);}

// ---------- Sticky bar ----------
function StickyBar() {
  return (
    <div className="stickybar">
      <div>
        <span className="stickybar__from">picked by</span>
        <span className="stickybar__price" style={{ fontSize: 18 }}>Jen</span>
      </div>
      <a href="#shop" className="btn btn--primary btn--sm">
        Browse the collection
      </a>
    </div>);
}

// ---------- Page ----------
function ServicePage({ mobile }) {
  return (
    <div className={`page ${mobile ? "page--mobile" : "page--desktop"}`}>
      <div className="grain" />
      <TopNav mobile={mobile} />
      <Hero mobile={mobile} />
      <RetailShop />
      <Curator mobile={mobile} />
      <Categories mobile={mobile} />
      <FinalCTA mobile={mobile} />
      {mobile && <StickyBar />}
    </div>);
}

// ---------- Tweaks ----------
const RETAIL_DEFAULTS = /*EDITMODE-BEGIN*/{
  "candle": "#7C6B8A",
  "displayFont": "LeJour",
  "showWhimsy": true
} /*EDITMODE-END*/;

function App() {
  const [isMobile, setIsMobile] = useState(typeof window !== "undefined" && window.matchMedia("(max-width: 768px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 768px)");
    const onChange = (e) => setIsMobile(e.matches);
    mq.addEventListener ? mq.addEventListener("change", onChange) : mq.addListener(onChange);
    return () => { mq.removeEventListener ? mq.removeEventListener("change", onChange) : mq.removeListener(onChange); };
  }, []);

  const [t, setTweak] = useTweaks(RETAIL_DEFAULTS);

  useEffect(() => {
    const r = document.documentElement;
    r.style.setProperty("--candle", t.candle);
    r.style.setProperty("--display-font", t.displayFont === "LeJour" ? "'LeJour', 'Cormorant Garamond', serif" : "'Cormorant Garamond', 'Le Jour Serif', serif");
  }, [t]);

  return (
    <>
      <ServicePage mobile={isMobile} />
    </>);
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
