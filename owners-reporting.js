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
    ["toKeep", "Money to keep"], ["bills", "Bills paid"], ["leftOver", "Left over after bills"],
    ["bank", "Bank balance at week end"], ["ownerMoney", "Money added by owners"],
  ];

  function renderReports({ data, week, day, addDays, esc }) {
    const report = data.reporting[week] || {};
    const evaluation = (date) => {
      const record = data.weeks.find((w) => w.week === date);
      return { ...record?.numbers, toKeep: record?.toKeep, leftOver: record?.leftOver };
    };
    const calendarStamp = (date) => new Date(date).toLocaleDateString("en-US", {
      timeZone: "America/New_York", month: "short", day: "numeric",
    });
    const metricRows = (rows) => `<dl class="report-metrics">${rows.map(({ label, value, format }) =>
      `<div><dt>${label}</dt><dd>${valueText(value, format)}</dd></div>`).join("")}</dl>`;
    const state = (key) => {
      const { report: source, attempt } = report[key] || {};
      if (source) return `${source.automatic ? "Collected automatically" : "Verified import"} · ${source.asOf ? day(source.asOf) : calendarStamp(source.at)}`;
      if (attempt?.state === "failed") return "Collection failed · Retrying when available";
      if (attempt?.state === "missing") return "Source connection needed";
      return "Awaiting verified figures";
    };
    const panel = (key, extra = []) => {
      const info = data.reportSources[key];
      const values = report[key]?.report?.values || {};
      const rows = [...extra, ...info.metrics.map((m) => ({ ...m, value: values[m.key] }))];
      return `<article class="panel report-panel"><header><h3>${info.title}</h3><p class="cap">${info.source}</p></header>
        ${metricRows(rows)}<p class="report-status">${state(key)}</p></article>`;
    };
    const sourceData = (date, key) => data.reporting[date]?.[key]?.report?.values || {};
    const completeWeek = week < data.thisWeek ? week : addDays(data.thisWeek, -7);
    const weeks = Array.from({ length: 8 }, (_, i) => addDays(completeWeek, -(7 - i) * 7));
    const series = [
      ["Money to keep", "money", (date) => evaluation(date).toKeep],
      ["Left over after bills", "money", (date) => evaluation(date).leftOver],
      ["Appointments", "count", (date) => sourceData(date, "studio").appointments],
      ["Recurring membership sales", "money", (date) => sourceData(date, "members").recurringSales],
      ["Website sessions", "count", (date) => sourceData(date, "ga").sessions],
      ["Emails sent", "count", (date) => sourceData(date, "email").sent],
    ];
    const trendRow = ([label, format, read]) => {
      const points = weeks.map(read);
      const cells = [points.slice(0, 4), points.slice(4)].map((part) => {
        const received = part.filter(Number.isFinite);
        return received.length === 4 ? valueText(received.reduce((total, amount) => total + amount, 0), format)
          : `<span class="report-missing">${received.length} of 4 weeks</span>`;
      });
      return `<tr><th scope="row">${label}</th><td>${cells[1]}</td><td>${cells[0]}</td></tr>`;
    };
    const channels = report.ga?.report?.channels;
    const attribution = channels?.length ? `<div class="scroll"><table class="weeks report-table"><thead>
      <tr><th scope="col">Channel</th><th scope="col">Sessions</th><th scope="col">Key events</th></tr></thead>
      <tbody>${channels.map((row) => `<tr><th scope="row">${esc(row.channel)}</th><td>${valueText(row.sessions, "count")}</td><td>${valueText(row.keyEvents, "count")}</td></tr>`).join("")}</tbody></table></div>`
      : `<p class="cap">${Array.isArray(channels) ? "GA4 reported no channel rows." : "Awaiting verified channel data."}</p>`;

    return `<section id="weekly-reports" class="weekly-reports" aria-labelledby="reports-heading">
      <div><h2 id="reports-heading">Weekly business reports</h2>
        <p class="cap">${day(week)}–${day(addDays(week, 6))} · Monday through Sunday. Missing means a figure is awaiting verification.</p></div>
      <div class="report-grid">
        ${panel("finance", evaluationRows.map(([key, label]) => ({ label, format: "money", value: evaluation(week)[key] })))}
        ${panel("sales")}${panel("studio")}${panel("members")}${panel("ga")}${panel("email")}
      </div>
      <article class="panel report-detail"><h3>Marketing attribution</h3><p class="cap">GA4 traffic and key events grouped by session channel. Key events are website actions tracked in GA4.</p>${attribution}</article>
      <article class="panel report-detail"><h3>Rolling business trends</h3>
        <p class="cap">Four-week totals appear when all four weeks have figures. Compare the two periods to see what changed.</p>
        <div class="scroll"><table class="weeks report-table"><thead><tr><th scope="col">Metric</th>
        <th scope="col">Latest four weeks<br><small>${day(weeks[4])}–${day(addDays(weeks[7], 6))}</small></th>
        <th scope="col">Previous four weeks<br><small>${day(weeks[0])}–${day(addDays(weeks[3], 6))}</small></th></tr></thead>
        <tbody>${series.map(trendRow).join("")}</tbody></table></div>
      </article>
    </section>`;
  }
  window.renderOwnersReports = renderReports;
})();
