/* global React, useState, useEffect */
// One product's own page, at /shop/<slug>. Uses the shop code in
// retail-shop.jsx; retail.jsx decides when to show it.

// ---------- Product page (/shop/<slug>) ----------
function ShareProduct({ product, variant }) {
  const [canShare, setCanShare] = useState(false);
  const [status, setStatus] = useState("");
  const url = `https://floatarete.com${retailProductPath(product, variant)}`;
  useEffect(() => { setCanShare(typeof navigator.share === "function"); }, []);
  async function copy() {
    try { await navigator.clipboard.writeText(url); setStatus("Link copied."); }
    catch { setStatus(`Copy this link: ${url}`); }
  }
  async function share() {
    try { await navigator.share({ title: product.name, text: `${product.name} at Areté`, url }); }
    catch (error) { if (error.name !== "AbortError") copy(); }
  }
  return <div className="shop-share">
    {canShare && <button type="button" onClick={share}>Share</button>}
    <button type="button" onClick={copy}>Copy link</button>
    <p className="shop-share__status" role="status" aria-live="polite">{status}</p>
  </div>;
}

function RelatedProducts({ product, products }) {
  const related = products.filter((other) => other.id !== product.id && other.category === product.category).slice(0, 4);
  if (!related.length) return null;
  return <section className="shop-related" aria-labelledby="shop-related-title">
    <h2 id="shop-related-title">More <em>{product.category.toLocaleLowerCase()}</em> finds</h2>
    <div className="shop-related__grid">{related.map((other) => <a key={other.id} className="shop-related__item" href={retailProductPath(other)}>
      <img src={other.variants[0].image} alt="" loading="lazy" width="300" height="300" />
      <span className="shop-product__brand">{other.brand}</span>
      <span className="shop-related__name">{other.name}</span>
      <span>{retailProductPrice(other, other.variants[0])}</span>
    </a>)}</div>
  </section>;
}

function ProductPage({ slug, shop }) {
  const { catalog, preview, stockChecked, addToBag, bagButton, bagPanel } = shop;
  const product = catalog.products.find((item) => item.slug === slug);
  const [index, setIndex] = useState(() => product ? retailOptionIndex(product, window.location.search) : 0);
  const [photoIndex, setPhotoIndex] = useState(0);
  if (!product) return <section className="shop-page shop-page--missing"><h1>This item is no longer in the online shop.</h1><p><a className="shop-add" href="/retail.html#shop">Browse the collection</a></p></section>;

  const option = product.variants[index] || product.variants[0];
  const studioOnly = product.purchaseMode === "studio_only";
  const canBuy = !studioOnly && (preview || option.stock > 0);
  const photos = product.images?.length ? product.images : [{ src: option.image, alt: `${product.name}${option.name ? ` in ${option.name}` : ""}` }];
  const photo = photos[photoIndex] || photos[0];
  const status = !stockChecked && !studioOnly ? "Checking stock…" : retailProductLabel(product, option, preview);
  const chooseOption = (next) => {
    setIndex(next); setPhotoIndex(0);
    // Keep the address in step with the chosen option, so a copied link opens it.
    const params = new URLSearchParams(window.location.search);
    const name = product.variants[next].name;
    if (name) params.set("option", retailOptionSlug(name)); else params.delete("option");
    const query = params.toString();
    window.history.replaceState(null, "", `/shop/${product.slug}${query ? `?${query}` : ""}`);
  };

  return <>
    <section className="shop-page" aria-labelledby="shop-product-title">
      <div className="shop-page__top">
        <nav className="shop-page__crumbs" aria-label="Breadcrumb"><a href="/retail.html#shop">Shop</a><span aria-hidden="true"> / </span><span>{product.category}</span></nav>
        {bagButton}
      </div>
      <div className="shop-page__inner">
        <div className="shop-page__photo">
          <img src={photo.src} alt={photo.alt} width="1000" height="1000" />
          {photos.length > 1 && <p className="shop-gallery__caption">{photo.alt}</p>}
          {photos.length > 1 && <div className="shop-gallery" aria-label="Product photos">{photos.map((image, number) => <button key={`${image.src}-${number}`} aria-label={`Show photo: ${image.alt}`} aria-pressed={photoIndex === number} onClick={() => setPhotoIndex(number)}><img src={image.src} alt={image.alt} width="100" height="100" loading="lazy" /></button>)}</div>}
        </div>
        <div className="shop-page__content">
          <p className="shop-product__brand">{product.brand}</p>
          <h1 id="shop-product-title">{product.name}</h1>
          <p className="shop-page__price">{retailProductPrice(product, option)}</p>
          {catalog.saleEndsAt && <RetailSaleNotice />}
          {product.variants.length > 1 ? <label className="shop-option"><span>{studioOnly ? "Styles" : "Choose an option"}</span><select value={index} onChange={(event) => chooseOption(Number(event.target.value))}>{product.variants.map((variant, number) => <option key={variant.id} value={number}>{variant.name || "Original"}</option>)}</select></label> : option.name ? <p>{option.name}</p> : null}
          <p className="shop-page__availability" role="status">{status}{product.fulfillment === "pickup_only" ? " · Pickup only" : product.fulfillment === "ground_only" ? " · Ships by USPS ground" : ""}</p>
          {!studioOnly && <button className="shop-add" disabled={!stockChecked || !canBuy} onClick={() => addToBag(product, index)}>{!stockChecked ? "Checking stock…" : preview ? "Try in bag" : canBuy ? "Add to bag" : retailStockLabel(option, preview)}</button>}
          {(studioOnly || (stockChecked && !canBuy)) && <p className="shop-page__call">Call the studio at <a href={`tel:+1${STUDIO_PHONE.replace(/-/g, "")}`}>{STUDIO_PHONE}</a> to check availability in store.</p>}
          <ShareProduct product={product} variant={option} />
          <div className="shop-page__description">{product.description.split(/\n\s*\n/).map((paragraph, number) => <p key={number}>{paragraph}</p>)}</div>
          {!studioOnly && option.sku && <p className="shop-page__sku">Product code: {option.sku}</p>}
          {!studioOnly && <div className="shop-page__policies"><ShopPreparation fulfillment={product.fulfillment === "pickup_only" ? "pickup" : undefined} /><ShopReturns /></div>}
          <p className="shop-page__back"><a href="/retail.html#shop">← Back to the whole collection</a></p>
        </div>
      </div>
      {bagPanel}
    </section>
    <RelatedProducts product={product} products={catalog.products} />
  </>;
}
