(() => {
  const formatNumber = new Intl.NumberFormat("en-US");
  const formatPercent = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, style: "percent", signDisplay: "exceptZero" });
  const dateSpan = (date, length, addDays) => Array.from({ length }, (_, i) => addDays(date, i));

  function renderMarketing({ data, week, day, addDays, esc }) {
    const ending = addDays(week, 6);
    const all = data.activities || [];
    const types = data.activityTypes || {};
    const activities = all.filter((item) => item.date >= week && item.date <= ending).sort((a, b) => a.date.localeCompare(b.date));
    const allTraffic = Object.values(data.reporting).flatMap((sources) => sources.ga?.report?.traffic || []);
    const sessions = new Map(allTraffic.flatMap((traffic) => (traffic.daily || []).map((row) => [row.date, row.sessions])));
    const tagged = allTraffic.flatMap((traffic) => traffic.campaigns || []);
    const days = dateSpan(week, 7, addDays);
    const max = Math.max(1, ...days.map((date) => sessions.get(date) ?? 0));
    const points = days.map((date) => {
      const value = sessions.get(date);
      const labels = activities.filter((activity) => activity.date === date);
      return `<li><span>${day(date)}</span>${Number.isFinite(value) ? `<span class="traffic-track" aria-hidden="true">
        <span style="width:${value / max * 100}%"></span></span><b>${formatNumber.format(value)}</b>`
        : '<span class="report-missing">Missing</span>'}${labels.length ? `<small>${labels.length} ${labels.length === 1 ? "activity" : "activities"}</small>` : ""}</li>`;
    });
    const totalOn = (dates) => dates.every((date) => sessions.has(date))
      ? dates.reduce((sum, date) => sum + sessions.get(date), 0)
      : null;
    const entry = (activity) => {
      const currentDays = dateSpan(activity.date, 3, addDays);
      const previousDays = dateSpan(addDays(activity.date, -7), 3, addDays);
      const current = totalOn(currentDays), previous = totalOn(previousDays);
      const matching = tagged.filter((row) => row.tag === activity.tag && currentDays.includes(row.date));
      const campaignTotal = matching.reduce((sum, row) => sum + row.sessions, 0);
      const overlap = all.filter((other) => other.id !== activity.id && other.date >= addDays(activity.date, -2) && other.date <= currentDays[2]).length;
      let comparison = "";
      if (current !== null && previous !== null) {
        const relative = previous > 0 ? ` (${formatPercent.format((current - previous) / previous)})` : current > 0 ? " (from zero)" : "";
        comparison = ` compared with ${formatNumber.format(previous)} on the same weekdays a week earlier${relative}.`;
      }
      const siteTraffic = current === null ? "Three-day site traffic is missing." : `${formatNumber.format(current)} sitewide sessions${comparison || ". Prior-week traffic is missing."}`;
      const campaignTraffic = matching.length ? `${formatNumber.format(campaignTotal)} tagged sessions reported.`
        : activity.tag ? "Awaiting GA4 sessions for this tag." : "Campaign tag unavailable.";
      return `<li><div class="activity-head"><div><span class="cap">${day(activity.date)} · ${esc(types[activity.type])}</span>
        <h4>${esc(activity.label)}</h4></div><button class="lnk" type="button" data-remove-activity="${esc(activity.id)}" aria-label="Remove ${esc(activity.label)}">Remove</button></div>
        <p>${siteTraffic}</p><p>${campaignTraffic}</p>
        ${overlap ? `<p class="cap">${overlap} other ${overlap === 1 ? "activity overlaps" : "activities overlap"} this window.</p>` : ""}</li>`;
    };
    const last = ending < data.today ? ending : data.today;
    return `<article class="panel report-detail" id="marketing-activity" aria-labelledby="activity-heading">
      <h3 id="activity-heading">Marketing activity and traffic</h3>
      <p class="cap">See when activity went out and what traffic did in the three days starting that day. Sitewide changes include all traffic. Tagged sessions show visits that used a campaign link.</p>
      <div class="marketing-grid"><div><h4>Website sessions by day</h4><ol class="traffic-days">${points.join("")}</ol></div>
        <div><h4>What went out</h4>${activities.length ? `<ul class="activity-list">${activities.map(entry).join("")}</ul>`
          : '<p class="cap">No marketing activities logged for this week.</p>'}</div></div>
      ${last >= week ? `<details class="activity-log"><summary>Log an activity</summary>
        <form id="add-activity" class="activity-form">
          <label>Date<input class="in" name="date" type="date" min="${week}" max="${last}" value="${last}" required></label>
          <label>Type<select name="type">${Object.entries(types).map(([key, label]) => `<option value="${esc(key)}">${esc(label)}</option>`).join("")}</select></label>
          <label>Activity name<input class="in" name="label" maxlength="80" required placeholder="December newsletter"></label>
          <label>Campaign tag, if used<input class="in" name="tag" maxlength="60" autocapitalize="none" placeholder="december-newsletter" aria-describedby="activity-tag-help"></label>
          <p class="cap" id="activity-tag-help">Use the campaign name from the link you shared.</p><button class="btn">Save activity</button>
        </form></details>` : ""}</article>`;
  }
  window.renderOwnersMarketing = renderMarketing;
})();
