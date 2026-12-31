(() => {
  const formatters = {
    count: new Intl.NumberFormat("en-US"),
    money: new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }),
    rate: new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 2 }),
  };
  const valueText = (value, format) => Number.isFinite(value)
    ? formatters[format].format(value / ({ money: 100, rate: 10000 }[format] || 1))
    : '<span class="report-missing">Missing</span>';
  const evaluationRows = [
    ["toKeep", "Money to keep", "up"], ["bills", "Bills paid"], ["leftOver", "Left over after bills", "up"],
    ["bank", "Bank balance at week end", "up"], ["ownerMoney", "Money added by owners"],
  ];
  const comparisonFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
  function changeText(value, previous, format, direction, eligible) {
    if (!eligible || !Number.isFinite(value) || !Number.isFinite(previous)) {
      return '<span class="report-delta report-missing">No comparison</span>';
    }
    const difference = value - previous;
    if (!difference) return '<span class="report-delta">No change</span>';
    const up = difference > 0;
    const favorable = direction && (up === (direction === "up"));
    const tone = direction ? (favorable ? "good" : "low") : "neutral";
    const status = direction ? (favorable ? "Favorable change" : "Needs attention") : "Change";
    let label = "From zero";
    if (format === "rate" || previous !== 0) {
      const magnitude = format === "rate" ? Math.abs(difference) / 100 : 100 * Math.abs(difference / previous);
      label = `${up ? "+" : "−"}${magnitude < 0.1 ? "<0.1" : comparisonFormat.format(magnitude)}${format === "rate" ? " pp" : "%"}`;
    }
    return `<span class="report-delta ${tone}" aria-label="${status}: ${label}">${label}</span>`;
  }

  const sourceGroups = { Referral: "referral", "AI Assistants": "ai" };
  function channelSources({ channel, sources, esc }) {
    if (!Object.hasOwn(sourceGroups, channel)) return esc(channel);
    const rows = sources?.[sourceGroups[channel]];
    const detail = !Array.isArray(rows) ? '<p>Source details are awaiting verification.</p>' : rows.length ?
      `<ul>${rows.map(({ source, sessions, engagedSessions }) => `<li><span>${esc(source)}</span>
        <span>${valueText(sessions, "count")} ${sessions === 1 ? "visit" : "visits"} · ${valueText(engagedSessions, "count")} engaged</span></li>`).join("")}</ul>` :
      '<p>Google Analytics found no source rows.</p>';
    return `<details class="channel-sources"><summary>${esc(channel)}</summary>${detail}${channel === "AI Assistants" ?
      '<p>These visits came through links that Google recognized as coming from an AI assistant.</p>' : ""}</details>`;
  }

  function renderReports({ data, week, day, addDays, esc }) {
    const report = data.reporting[week] || {};
    const prior = addDays(week, -7);
    const selectedWeekComplete = week < data.thisWeek;
    const evaluation = (date) => {
      const record = data.weeks.find((w) => w.week === date);
      return { ...record?.numbers, toKeep: record?.toKeep, leftOver: record?.leftOver };
    };
    const calendarStamp = (date) => new Date(date).toLocaleDateString("en-US", {
      timeZone: "America/New_York", month: "short", day: "numeric",
    });
    const metricRows = (rows) => `<dl class="report-metrics">${rows.map(({ label, value, previous, format, direction }) =>
      `<div><dt>${label}</dt><dd>${valueText(value, format)}${changeText(value, previous, format, direction, selectedWeekComplete)}</dd></div>`).join("")}</dl>`;
    const state = (key) => {
      const { report: source, attempt } = report[key] || {};
      if (source) return `${source.automatic ? "Collected automatically" : "Verified import"} · ${source.asOf ? day(source.asOf) : calendarStamp(source.at)}`;
      if (attempt?.state === "failed") return "Collection failed · Retrying when available";
      if (attempt?.state === "missing") return "Source connection needed";
      return "Awaiting verified figures";
    };
    const sourceData = (date, key) => data.reporting[date]?.[key]?.report?.values || {};
    const panel = (key, extra = []) => {
      const info = data.reportSources[key];
      const values = sourceData(week, key), previous = sourceData(prior, key);
      const metrics = info.metrics.filter((m) => m.key !== "linkTaps" || values.linkTaps !== undefined || previous.linkTaps !== undefined);
      const rows = [...extra, ...metrics.map((m) => ({ ...m, value: values[m.key], previous: previous[m.key] }))];
      return `<article class="panel report-panel"><header><h3>${info.title}</h3><p class="cap">${info.source}</p></header>
        ${metricRows(rows)}<p class="report-status">${state(key)}</p></article>`;
    };
    const evaluationRowsForWeek = evaluationRows.map(([key, label, direction]) => ({
      label, direction, format: "money", value: evaluation(week)[key], previous: evaluation(prior)[key],
    }));
    const summary = [
      evaluationRowsForWeek[0], evaluationRowsForWeek[2],
      { label: "Appointments", value: sourceData(week, "studio").appointments, previous: sourceData(prior, "studio").appointments, direction: "up", format: "count" },
      { label: "Website sessions", value: sourceData(week, "ga").sessions, previous: sourceData(prior, "ga").sessions, direction: "up", format: "count" },
    ];
    const completeWeek = week < data.thisWeek ? week : addDays(data.thisWeek, -7);
    const weeks = Array.from({ length: 8 }, (_, i) => addDays(completeWeek, -(7 - i) * 7));
    const series = [
      ["Money to keep", "money", (date) => evaluation(date).toKeep, "up"],
      ["Left over after bills", "money", (date) => evaluation(date).leftOver, "up"],
      ["Appointments", "count", (date) => sourceData(date, "studio").appointments, "up"],
      ["Recurring membership sales", "money", (date) => sourceData(date, "members").recurringSales, "up"],
      ["Website sessions", "count", (date) => sourceData(date, "ga").sessions, "up"],
      ["Emails sent", "count", (date) => sourceData(date, "email").sent],
      ["Instagram views", "count", (date) => sourceData(date, "instagram").views, "up"],
    ];
    const trendRow = ([label, format, read, direction]) => {
      const points = weeks.map(read);
      const [recent, earlier] = [points.slice(4), points.slice(0, 4)].map((part) => {
        const received = part.filter(Number.isFinite);
        const total = received.length === 4 ? received.reduce((sum, amount) => sum + amount, 0) : null;
        return { total, text: total === null ? `<span class="report-missing">${received.length} of 4 weeks</span>` : valueText(total, format) };
      });
      return `<tr><th scope="row">${label}</th><td>${recent.text}</td><td>${earlier.text}</td><td>${changeText(recent.total, earlier.total, format, direction, true)}</td></tr>`;
    };
    const channels = report.ga?.report?.channels;
    const sources = report.ga?.report?.traffic?.sources;
    const priorChannels = new Map((data.reporting[prior]?.ga?.report?.channels || []).map((row) => [row.channel, row.sessions]));
    const attribution = channels?.length ? `<div class="scroll"><table class="weeks report-table"><thead>
      <tr><th scope="col">Channel</th><th scope="col">Sessions</th><th scope="col">Session change</th><th scope="col">Key events</th></tr></thead>
      <tbody>${channels.map((row) => `<tr><th scope="row">${channelSources({ channel: row.channel, sources, esc })}</th><td>${valueText(row.sessions, "count")}</td><td>${changeText(row.sessions, priorChannels.get(row.channel), "count", "up", selectedWeekComplete)}</td><td>${valueText(row.keyEvents, "count")}</td></tr>`).join("")}</tbody></table></div>`
      : `<p class="cap">${Array.isArray(channels) ? "GA4 reported no channel rows." : "Awaiting verified channel data."}</p>`;

    return `<section id="weekly-reports" class="weekly-reports" aria-labelledby="reports-heading">
      <div><h2 id="reports-heading">Weekly business reports</h2>
        <p class="cap">${day(week)}–${day(addDays(week, 6))}${selectedWeekComplete ? ` compared with ${day(prior)}–${day(addDays(prior, 6))}` : " · Week still in progress"}.</p>
        <p class="cap">Green signals a favorable change. Red flags a change to review. Rate changes use percentage points (pp).</p></div>
      <dl class="report-summary">${summary.map(({ label, value, previous, format, direction }) => `<div class="panel"><dt>${label}</dt>
        <dd>${valueText(value, format)}</dd><dd>${changeText(value, previous, format, direction, selectedWeekComplete)}</dd></div>`).join("")}</dl>
      <div class="report-grid">
        ${panel("finance", evaluationRowsForWeek)}
        ${panel("sales")}${panel("studio")}${panel("members")}${panel("ga")}${panel("email")}${panel("instagram")}
      </div>
      <article class="panel report-detail" id="traffic-sources"><h3>Marketing attribution</h3><p class="cap">Visits and key events by channel. Open Referral or AI Assistants to see the referring sites.</p>${attribution}</article>
      ${window.renderOwnersMarketing?.({ data, week, day, addDays, esc }) || ""}
      <article class="panel report-detail"><h3>Rolling business trends</h3>
        <p class="cap">Four-week totals appear when all four weeks have figures. Compare the two periods to see what changed.</p>
        <div class="scroll"><table class="weeks report-table"><thead><tr><th scope="col">Metric</th>
        <th scope="col">Latest four weeks<br><small>${day(weeks[4])}–${day(addDays(weeks[7], 6))}</small></th>
        <th scope="col">Previous four weeks<br><small>${day(weeks[0])}–${day(addDays(weeks[3], 6))}</small></th><th scope="col">Change</th></tr></thead>
        <tbody>${series.map(trendRow).join("")}</tbody></table></div>
      </article>
    </section>`;
  }
  window.renderOwnersReports = renderReports;
})();
