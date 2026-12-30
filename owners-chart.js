// The one chart on the owners page: money to keep, week by week, against the
// amount an average week needs. Returns SVG text; owners.js places it.
window.ownersChart = (() => {
  // Round steps for the scale: 1, 2 or 5 times a power of ten.
  function step(span) {
    const rough = span / 4, power = 10 ** Math.floor(Math.log10(rough || 1));
    return [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough);
  }
  // weeks: [{ week, label, toKeep }] in dollars, null when not entered.
  function draw({ weeks, needed, selected, width, dollars }) {
    const H = 250, top = 24, bottom = 30, left = 58, right = 4;
    const values = weeks.map((w) => w.toKeep).filter((v) => v !== null);
    const high = Math.max(0, needed ?? 0, ...values), low = Math.min(0, ...values);
    const by = step(high - low || 100), max = Math.ceil(high / by) * by || by, min = Math.floor(low / by) * by;
    const y = (v) => top + (max - v) / (max - min) * (H - top - bottom);
    const band = (width - left - right) / weeks.length, thick = Math.min(24, band * 0.6);
    const every = Math.ceil(56 / band);
    const chosen = weeks.findIndex((w) => w.week === selected);
    let grid = "";
    for (let v = min; v <= max + by / 2; v += by) grid += `<line class="${v === 0 ? "base" : "grid"}" x1="${left}" x2="${width - right}" y1="${y(v)}" y2="${y(v)}"/><text x="${left - 8}" y="${y(v) + 4}" text-anchor="end">${dollars(v)}</text>`;
    const bars = weeks.map((w, i) => {
      const x = left + band * i + (band - thick) / 2, now = w.week === selected;
      let bar = "";
      if (w.toKeep !== null) {
        const from = y(0), to = y(w.toKeep), up = w.toKeep >= 0, r = Math.min(4, Math.abs(from - to));
        const inner = to + (up ? r : -r), sweep = up ? 1 : 0;
        bar = `<path class="bar" d="M${x} ${from}V${inner}A${r} ${r} 0 0 ${sweep} ${x + r} ${to}H${x + thick - r}A${r} ${r} 0 0 ${sweep} ${x + thick} ${inner}V${from}Z"/>`;
        if (now) bar += `<text class="val" x="${x + thick / 2}" y="${up ? to - 7 : to + 16}" text-anchor="middle">${dollars(w.toKeep)}</text>`;
      }
      const name = now || ((weeks.length - 1 - i) % every === 0 && (chosen < 0 || Math.abs(i - chosen) >= every)) ? `<text class="wk" x="${x + thick / 2}" y="${H - 8}" text-anchor="middle">${w.label}</text>` : "";
      return `<g class="${now ? "now" : ""}" tabindex="0" role="button" data-week="${w.week}" data-x="${(x + thick / 2) / width}" aria-label="Week of ${w.label}: ${w.toKeep === null ? "not entered" : dollars(w.toKeep) + " to keep"}">${bar}${name}<rect class="hit" x="${left + band * i}" y="${top}" width="${band}" height="${H - top}"/></g>`;
    }).join("");
    const line = needed === null ? "" : `<line class="need" x1="${left}" x2="${width - right}" y1="${y(needed)}" y2="${y(needed)}"/><text x="${left + 4}" y="${y(needed) - 7}">Needed each week: ${dollars(needed)}</text>`;
    return `<svg viewBox="0 0 ${width} ${H}" role="group" aria-label="Money to keep each week">${grid}${bars}<g pointer-events="none">${line}</g></svg>`;
  }
  return { draw };
})();
