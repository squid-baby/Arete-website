/* global React */
const { useState, useEffect, useRef, useMemo } = React;

// ---------- Read FAQ JSON ----------
function readFaq() {
  try {
    const el = document.getElementById("faq-data");
    if (!el) return [];
    return JSON.parse(el.textContent || "[]");
  } catch (e) {
    console.warn("Could not parse faq-data JSON", e);
    return [];
  }
}

// ---------- Inject FAQPage schema from same JSON ----------
function injectFaqSchema(groups) {
  const flat = groups.flatMap((g) =>
    g.items.map((it) => ({
      "@type": "Question",
      "name": it.q,
      "acceptedAnswer": {
        "@type": "Answer",
        "text": it.a.replace(/<[^>]+>/g, "")
      }
    }))
  );
  const doc = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": flat
  };
  let tag = document.getElementById("__faq-schema");
  if (!tag) {
    tag = document.createElement("script");
    tag.type = "application/ld+json";
    tag.id = "__faq-schema";
    document.head.appendChild(tag);
  }
  tag.textContent = JSON.stringify(doc, null, 2);
}

// ---------- Shared TopNav ----------
const IconMenu = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <path d="M3 6h14M3 10h14M3 14h14" strokeLinecap="round" />
  </svg>
);

const IconClose = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
  </svg>
);

function TopNav({ mobile }) {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => { if (!mobile) setMenuOpen(false); }, [mobile]);

  useEffect(() => {
    if (!menuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [menuOpen]);

  return (
    <header className={`nav ${mobile ? "nav--mobile" : ""}`}>
      <div className="nav__inner">
        <a className="nav__brand" href="/" aria-label="Areté Float + Wellness, home">
          <img src="assets/arete-logo.png?v=2" alt="Areté Float + Wellness" style={{ width: mobile ? "88px" : "120px" }} />
        </a>

        {mobile ? (
          <button
            className="nav__menu"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}>
            {menuOpen ? <IconClose /> : <IconMenu />}
          </button>
        ) : (
          <nav className="nav__links" aria-label="Primary">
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
          <a href="blog.html">Blog</a>
          <a href="about.html">About</a>
          <a href="faq.html" aria-current="page" style={{ color: "var(--ink)", fontWeight: 500 }}>FAQ</a>
          <details className="nav__dropdown nav__retail">
            <summary className="nav__dropdown-trigger">Shop</summary>
            <div className="nav__dropdown-menu">
              <a href="/retail.html">Shop Areté Retail</a>
              <a href="/gift-cards.html">Gift Cards</a>
              <a href="/thorne-supplements.html">Thorne Supplements</a>
            </div>
          </details>

          <a href="https://decorbyarete.com" target="_blank" rel="noopener noreferrer">Decor</a>
          <a href="https://aretefloattank.floathelm.com/booking" target="_blank" rel="noopener noreferrer" className="nav__cta" style={{ backgroundColor: "rgb(13, 27, 62)" }}>Book Now</a>
          </nav>
        )}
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
          <a href="blog.html">Blog</a>
          <a href="about.html">About</a>
          <a href="faq.html" aria-current="page">FAQ</a>
          <details className="nav__mobile-retail nav__retail">
            <summary>Shop</summary>
            <a className="nav__mobile-sub" href="/retail.html">Shop Areté Retail</a>
            <a className="nav__mobile-sub" href="/gift-cards.html">Gift Cards</a>
            <a className="nav__mobile-sub" href="/thorne-supplements.html">Thorne Supplements</a>
          </details>

          <a href="https://decorbyarete.com" target="_blank" rel="noopener noreferrer">Decor</a>
          <a href="https://aretefloattank.floathelm.com/booking" target="_blank" rel="noopener noreferrer" className="nav__mobile-cta">Book Now</a>
        </div>
      )}
    </header>
  );
}

// ---------- Shared Footer (reuses blog-footer styles) ----------
function Footer() {
  return (
    <footer className="blog-footer">
      <div className="blog-footer__inner">
        <a className="blog-footer__brand" href="/">
          <img src="assets/arete-logo.png?v=2" alt="Areté Float + Wellness" />
          <span>Carrboro &middot; NC</span>
        </a>
        <ul className="blog-footer__links">
          <li><a href="float.html">Float</a></li>
          <li><a href="sauna.html">Sauna</a></li>
          <li><a href="/contrast-therapy">Contrast Therapy</a></li>
          <li><a href="/massage">Massage</a></li>
          <li><a href="halotherapy.html">Halotherapy</a></li>
          <li><a href="retail.html">Retail</a></li>
          <li><a href="memberships.html">Memberships</a></li>
          <li><a href="blog.html">Blog</a></li>
          <li><a href="/gift-cards.html">Gift Cards</a></li>
          <li><a href="terms.html">Terms &amp; Conditions</a></li>
          <li><a href="privacy.html">Privacy Policy</a></li>
          <li><a href="about.html">About</a></li>
          <li><a href="faq.html">FAQ</a></li>
        </ul>
        <div className="blog-footer__address">
          <strong style={{ color: "#fff", display: "block", marginBottom: 6 }}>Areté Float + Wellness</strong>
          213 E. Braxton Foushee St<br />
          Carrboro, NC 27510<br />
          <a href="tel:+19196369899">919-636-9899</a>
        </div>
      </div>
      <div className="blog-footer__copy">
        <span>&copy; 2026 Areté Float + Wellness. All rights reserved.</span>
        <span>A sanctuary for body, mind &amp; restoration.</span>
      </div>
    </footer>
  );
}

// ---------- FAQ accordion item ----------
function FaqItem({ q, a }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`faq-item ${open ? "is-open" : ""}`}>
      <button className="faq-item__q" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span>{q}</span>
        <span className="faq-item__caret" aria-hidden="true">
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M5 1v8M1 5h8" strokeLinecap="round" />
          </svg>
        </span>
      </button>
      <div className="faq-item__a">
        <div
          className="faq-item__a-inner"
          dangerouslySetInnerHTML={{ __html: a.split(/\n\n+/).map((p) => `<p>${p}</p>`).join("") }}
        />
      </div>
    </div>
  );
}

// ---------- TOC ----------
function Toc({ groups, active, onJump }) {
  return (
    <nav className="faq-toc" aria-label="FAQ topics">
      <h4 className="faq-toc__heading">Topics</h4>
      {groups.map((g) => (
        <a
          key={g.id}
          href={`#faq-${g.id}`}
          className={`faq-toc__link ${active === g.id ? "is-active" : ""}`}
          onClick={(e) => { e.preventDefault(); onJump(g.id); }}
        >
          {g.title}
        </a>
      ))}
    </nav>
  );
}

// ---------- App ----------
function App() {
  const groups = useMemo(readFaq, []);
  const [active, setActive] = useState(groups[0]?.id || "");
  const [isMobile, setIsMobile] = useState(
    typeof window !== "undefined" && window.matchMedia("(max-width: 768px)").matches
  );

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 768px)");
    const onChange = (e) => setIsMobile(e.matches);
    mq.addEventListener ? mq.addEventListener("change", onChange) : mq.addListener(onChange);
    return () => {
      mq.removeEventListener ? mq.removeEventListener("change", onChange) : mq.removeListener(onChange);
    };
  }, []);

  // Inject schema once
  useEffect(() => {
    if (groups.length) injectFaqSchema(groups);
  }, [groups]);

  // Track which group is in view
  useEffect(() => {
    const els = groups.map((g) => document.getElementById(`faq-${g.id}`)).filter(Boolean);
    if (!els.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            const id = e.target.id.replace(/^faq-/, "");
            setActive(id);
          }
        });
      },
      { rootMargin: "-30% 0px -60% 0px", threshold: 0 }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [groups]);

  const jumpTo = (id) => {
    const el = document.getElementById(`faq-${id}`);
    if (el) {
      const top = el.getBoundingClientRect().top + window.pageYOffset - 40;
      window.scrollTo({ top, behavior: "smooth" });
    }
  };

  return (
    <div className="info-page">
      <TopNav mobile={isMobile} />
      <main>
        <section className="info-hero">
          <div className="info-hero__eyebrow"><span>Frequently Asked</span></div>
          <h1 className="info-hero__title">Most of what you're <em>about to ask.</em></h1>
          <p className="info-hero__sub">
            What floating actually feels like, how cold the plunge really is, and everything we get asked at the front desk. If your question isn't here, call us at <a href="tel:+19196369899" style={{ color: "var(--ink)", borderBottom: "1px solid var(--candle)" }}>919-636-9899</a>.
          </p>
        </section>

        <div className="info-container">
          <div className="faq-layout">
            <Toc groups={groups} active={active} onJump={jumpTo} />
            <div>
              {groups.map((g) => (
                <section key={g.id} id={`faq-${g.id}`} className="faq-group">
                  <h2 className="faq-group__heading">{g.title}</h2>
                  {g.items.map((it, i) => <FaqItem key={i} q={it.q} a={it.a} />)}
                </section>
              ))}
            </div>
          </div>
        </div>

        <section className="info-visit">
          <h2>Still <em>have a question?</em></h2>
          <p>The fastest answer is usually a phone call. We pick up during open hours, Tuesday through Sunday.</p>
          <div className="info-visit__hours">
            <div className="info-visit__hours-cell"><h4>Tue–Fri</h4><p>10 AM – 6:30 PM</p></div>
            <div className="info-visit__hours-cell"><h4>Sat–Sun</h4><p>10 AM – 4 PM</p></div>
            <div className="info-visit__hours-cell"><h4>Monday</h4><p>Closed</p></div>
          </div>
          <a className="info-visit__cta" href="tel:+19196369899">Call 919-636-9899</a>
        </section>
      </main>
      <Footer />
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
