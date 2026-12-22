const giftCardUrl = "https://www.joinblvd.com/b/52268a33-85eb-4646-b0f0-8a61f9510654/widget?path=%2Fcart%2Fmenu%2FGift%20Cards%2FGIFT_CARD";
const pickupMessage = `Place your online orders by <strong>noon on Tuesday, December 22</strong> for local pickup before Christmas. Orders placed after noon will be available for pickup beginning Sunday, December 27.`;
const key = "arete-holiday-2026";

export function noticeDay(now, lastSeen) {
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York" }).format(now);
  return day >= "2026-12-17" && day <= "2026-12-27" && day !== lastSeen ? day : null;
}

function showHours() {
  let lastSeen;
  try { lastSeen = localStorage.getItem(key); } catch { /* Private browsing */ }
  const day = noticeDay(new Date(), lastSeen);
  if (!day || location.hash === "#book-now") return;

  const dialog = document.createElement("dialog");
  dialog.id = key;
  dialog.setAttribute("aria-labelledby", "holiday-title");
  dialog.innerHTML = `
    <style>
      html:has(#arete-holiday-2026[open]) { overflow: hidden }
      #arete-holiday-2026::backdrop { background: rgb(8 19 44 / 62%); backdrop-filter: blur(4px) }
      #arete-holiday-2026 {
        margin:auto; box-sizing:border-box; width:min(556px,94vw); max-width:none; max-height:92dvh;
        padding:0; border:0; border-radius:16px; background:#fcfaf6; color:#102143;
        font: 16px/1.32 Glacial,Arial,sans-serif; text-align:center; overscroll-behavior:contain;
        box-shadow:0 18px 80px #06132755;
      }
      #arete-holiday-2026 section { padding:0 clamp(16px,4vw,36px) 22px }
      #arete-holiday-2026 header { position:sticky; top:0; background:#fcfaf6; height:44px; display:grid; place-items:center; color:#98733e; letter-spacing:5px }
      #arete-holiday-2026 button { position:absolute; right:4px; top:0; width:44px; height:44px; background:none; border:none; font:26px Arial; color:#102143; cursor:pointer }
      #holiday-title { font:normal clamp(29px,7vw,39px)/1.2 LeJour,Georgia,serif; margin:0; color:inherit }
      #arete-holiday-2026 p { margin:9px 0 15px; font:inherit; color:inherit }
      #arete-holiday-2026 dl { margin:0; border-top:1px solid #ddd6ca }
      #arete-holiday-2026 dl div { display:flex; justify-content:space-between; padding:8px 0; border-bottom:1px solid #ddd6ca }
      #arete-holiday-2026 dd { margin:0; font-weight:bold; white-space:nowrap }
      #arete-holiday-2026 a { color:inherit; text-decoration:underline; text-underline-offset:3px; white-space:nowrap }
      #arete-holiday-2026 h3 { font:normal 21px Georgia,serif; margin:0 0 4px; color:inherit }
      #arete-holiday-2026 .pickup { background:#eee9f3; padding:13px; border-radius:9px; margin-top:15px }
      #arete-holiday-2026 footer { display:flex; gap:8px; margin:16px 0 12px }
      #arete-holiday-2026 footer a { flex:auto; background:#102143; color:white; padding:13px 2px; border-radius:24px; text-decoration:none }
      #arete-holiday-2026 footer a:first-child { background:transparent; color:#102143; border:1px solid }
      #arete-holiday-2026 footer a:hover { background:#645476; color:white }
      @media(max-width:480px) { #arete-holiday-2026 { font-size:15px } }
    </style>
    <header><span aria-hidden="true">✧ ✦ ✧</span><button autofocus aria-label="Close holiday hours">×</button></header>
    <section>
      <h2 id="holiday-title">Holiday Hours</h2>
      <p>We’re taking a little time to rest and recharge this holiday season. Please keep our special hours in mind when planning your visit!</p>
      <dl>
        <div><dt>Tuesday, Dec 22</dt><dd>10 AM – 1 PM</dd></div>
        <div><dt>Wed, Dec 23 – Sat, Dec 26</dt><dd>Closed</dd></div>
        <div><dt>Sunday, Dec 27</dt><dd>11:30 AM – 3 PM</dd></div>
      </dl>
      <p>Just stopping by to shop? Please call <a href="tel:+19196369899">919-636-9899</a> before heading over, as our studio hours are based on scheduled appointments.</p>
      <h3>Gift Cards Available 24/7</h3>
      Even when we’re closed, you can still give the gift of relaxation! Gift cards are available anytime at our self-serve station on the front porch or <a href="${giftCardUrl}" aria-label="Purchase gift cards online">online</a>.
      <div class="pickup">
        <h3>Holiday Order Deadline</h3>
        ${pickupMessage}
      </div>
      <footer>
        <a href="/retail.html#shop">Shop Online</a>
        <a href="${giftCardUrl}">Purchase Gift Cards</a>
      </footer>
      Wishing you a peaceful and joyful holiday season!<br>♡ The Areté Team
    </section>`;
  dialog.addEventListener("click", event => {
    if (event.target.closest("button,a")) dialog.close();
  });
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  try { localStorage.setItem(key, day); } catch { /* Storage unavailable */ }
}

if (typeof document !== "undefined") {
  // React can recreate the shop after the initial page load.
  customElements.define("holiday-pickup", class extends HTMLElement {
    connectedCallback() {
      this.innerHTML = noticeDay(new Date())
        ? `<div class="retail-shop__notice" role="note"><strong>Holiday Order Deadline</strong><br>${pickupMessage}</div>`
        : "";
    }
  });
  showHours();
}
