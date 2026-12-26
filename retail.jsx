/* global React, useState, useEffect */
// The /retail.html page layout (menu, hero, notes) and the switch between the
// shop page and a product page. The shop itself is in retail-shop.jsx and the
// product page in retail-product-page.jsx; both load before this file.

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
              <a href="#" className="nav__dropdown-trigger" onClick={(event) => event.preventDefault()}>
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
function Hero({ mobile, sale }) {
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
        {sale ? <RetailSaleNotice /> : <p className="hero__lede">
          A small shop tucked inside Areté with home goods, apothecary, skincare, books, cards, and gifts. We try to bring in things that feel a little less everywhere, though sometimes a good find is simply a good find.
        </p>}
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
  const shop = useRetailShop();
  return (
    <div className={`page ${mobile ? "page--mobile" : "page--desktop"}`}>
      <div className="grain" />
      <TopNav mobile={mobile} />
      {RETAIL_PRODUCT_PAGE ? <ProductPage shop={shop} slug={RETAIL_PRODUCT_PAGE.slug} /> : <>
      <Hero mobile={mobile} sale={shop.catalog.saleEndsAt} />
      <RetailShop shop={shop} />
      <Curator mobile={mobile} />
      <Categories mobile={mobile} />
      <FinalCTA mobile={mobile} />
      {mobile && <StickyBar />}
      </>}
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
