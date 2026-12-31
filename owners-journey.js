(() => {
  const counts = new Intl.NumberFormat("en-US");
  const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
  const number = (value) => Number.isFinite(value) ? counts.format(value) : '<span class="journey-missing">—</span>';
  const percent = (value) => decimal.format(value) + "%";
  const fraction = (part, whole) => Number.isFinite(part) && whole > 0 ? part / whole : null;
  const bookingSteps = [["clicked", "Clicked Book"], ["continued", "Continued to Boulevard"], ["checkout", "Reached booking checkout"], ["confirmed", "Completed booking"]];
  const retailSteps = [["bag", "Had items in the bag"], ["clicked", "Chose to continue to payment"], ["payment", "Sent to Stripe"]];

  function weekChange(value, previous) {
    if (!Number.isFinite(value) || !Number.isFinite(previous)) return "";
    if (value === previous) return '<span class="journey-delta neutral">No change</span>';
    const up = value > previous;
    const label = previous ? `${up ? "+" : "−"}${percent(Math.abs(value - previous) / previous * 100)}` : "From zero";
    return `<span class="journey-delta ${up ? "good" : "low"}" aria-label="${up ? "Up" : "Down"} from last week ${label}">${label}</span>`;
  }

  function stepsList(values, steps) {
    const rows = steps.map(([key, label], index) => {
      const value = values?.[key];
      const previous = index ? values?.[steps[index - 1][0]] : undefined;
      const advanced = fraction(value, previous);
      const portion = fraction(value, values?.[steps[0][0]]);
      return `<li><span>${label}</span><strong>${number(value)}</strong>${portion === null ? "" : `<span class="journey-meter" aria-hidden="true"><i style="--value:${portion * 100}%"></i></span>`}
        ${advanced === null ? "" : `<small>${percent(advanced * 100)} continued</small>`}</li>`;
    });
    return `<ol class="journey-steps">${rows.join("")}</ol>`;
  }

  function biggestLoss(values, steps) {
    let result;
    for (let index = 1; index < steps.length; index++) {
      const [key, label] = steps[index], from = values?.[steps[index - 1][0]], to = values?.[key];
      if (!Number.isFinite(to) || !(from > to)) continue;
      if (!result || from - to > result.lost) result = { lost: from - to, rate: 100 * (1 - to / from), label };
    }
    return result;
  }

  function stageCard({ type, audience, previous, mobile, steps }) {
    const appointment = type === "booking";
    const ended = appointment ? "continued" : "payment";
    const initial = steps[0][0];
    const rate = fraction(audience?.[ended], audience?.[initial]);
    const earlier = fraction(previous?.[ended], previous?.[initial]);
    const drop = biggestLoss(audience, steps);
    const mobileRate = fraction(mobile?.payment, mobile?.bag);
    return `<article class="panel path-card">
      <div class="path-heading"><h3>${appointment ? "Appointments" : "Online shop"}</h3>
        ${rate === null ? "" : `<span class="journey-chip">${percent(rate * 100)} ${appointment ? "continued to Boulevard" : "reached Stripe"}</span>`}</div>
      ${stepsList(audience, steps)}
      ${drop ? `<p class="path-observation"><strong>${counts.format(drop.lost)} stopped</strong> before “${drop.label}” (${percent(drop.rate)} of the previous step).</p>` :
        !audience ? '<p class="cap path-note">Waiting for tracked visits.</p>' : ""}
      ${rate !== null && earlier !== null && rate !== earlier ? `<p class="cap path-note"><span class="journey-delta ${rate > earlier ? "good" : "low"}">${rate > earlier ? "+" : "−"}${decimal.format(Math.abs(rate - earlier) * 100)} pp</span> from last week</p>` : ""}
      ${appointment ? (audience?.confirmed === undefined ? '<p class="cap path-note">Confirmation is pending verification from Boulevard.</p>' : '<p class="cap path-note">Completed bookings are matched to the tracked website journey.</p>') :
        `${mobileRate === null ? "" : `<p class="cap path-note">On mobile, ${percent(mobileRate * 100)} of shoppers with items reached Stripe.</p>`}<p class="cap path-note">Sent to Stripe measures the handoff to payment.</p>`}
      </article>`;
  }

  function servicesTable(pages, current, prior, esc) {
    const entries = Object.entries(pages).map(([id, page]) => ({ ...page, ...current?.[id], old: prior?.[id]?.views }))
      .sort((a, b) => (b.views ?? -1) - (a.views ?? -1));
    const max = entries[0]?.views || 1;
    if (!entries.some((row) => Number.isFinite(row.views))) return '<p class="cap">Waiting for verified page views for this week.</p>';
    const rows = entries.map(({ name, path, views, old, clicks, confirmed }) => `<tr>
      <th scope="row"><a href="${esc(path)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>
        ${Number.isFinite(views) ? `<span class="journey-meter service-meter" aria-hidden="true"><i style="--value:${views / max * 100}%"></i></span>` : ""}</th>
      <td>${number(views)}${weekChange(views, old)}</td><td>${number(clicks)}</td><td>${number(confirmed)}</td></tr>`);
    return `<div class="scroll"><table class="weeks journey-services"><thead><tr><th>Service</th><th>Views</th><th>Book clicks</th><th>Booked</th></tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
  }

  window.renderOwnersJourney = ({ data, week, day, addDays, esc }) => {
    const prior = addDays(week, -7);
    const { values, journey } = data.reporting[week]?.ga?.report || {};
    const earlier = data.reporting[prior]?.ga?.report;
    const appointments = data.reporting[week]?.studio?.report?.values?.appointments;
    const priorAppointments = data.reporting[prior]?.studio?.report?.values?.appointments;
    const latest = Object.keys(data.reporting).filter((date) => date < data.thisWeek && data.reporting[date]?.ga?.report?.values?.sessions !== undefined).sort().at(-1);
    return `<section id="website-journey" aria-labelledby="journey-heading">
      <header class="journey-lead"><div><h2 id="journey-heading">From visit to booking</h2><p class="cap">${day(week)}–${day(addDays(week, 6))} · Google Analytics</p></div>
      ${values?.sessions !== undefined ? `<div class="journey-headlines">
        <div class="journey-visits"><strong>${number(values.sessions)}</strong><span>website visits</span>${weekChange(values.sessions, earlier?.values?.sessions)}</div>
        ${Number.isFinite(appointments) ? `<div class="journey-visits"><strong>${number(appointments)}</strong><span>studio appointments</span>${weekChange(appointments, priorAppointments)}</div>` : ""}
        </div>` :
        latest && latest !== week ? `<button type="button" class="btn ghost" data-report-week="${esc(latest)}">See the latest website report</button>` : ""}</header>
      <div class="journey-grid">
      <article class="panel journey-pages"><div class="path-heading"><h3>Most viewed services</h3><span class="journey-chip">Compared with last week</span></div>
        ${servicesTable(data.servicePages || {}, journey?.services, earlier?.journey?.services, esc)}
        <p class="cap path-note">Views and clicks can repeat. Booked counts people matched to a completed Boulevard journey. A dash means data is missing.</p>
      </article>
        ${stageCard({ type: "booking", audience: journey?.booking, previous: earlier?.journey?.booking, steps: bookingSteps })}
        ${stageCard({ type: "retail", audience: journey?.retail, previous: earlier?.journey?.retail, mobile: journey?.retailMobile, steps: retailSteps })}
      </div>
      <p class="cap journey-source">The paths count people who took the steps in order during the selected week.</p>
    </section>`;
  };
})();
