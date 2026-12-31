// Only these public service routes can enter the owners' aggregate report.
import { ShopError } from "./shop-core.mjs";

export const SERVICES = {
  float: { name: "Float therapy", path: "/float.html", aliases: ["/float", "/float.html"] },
  massage: { name: "Massage", path: "/massage", aliases: ["/massage", "/massage.html", "/Massage", "/Massage.html"] },
  contrast: { name: "Contrast therapy", path: "/contrast-therapy", aliases: ["/contrast-therapy", "/contrast-therapy.html", "/Contrast-Therapy", "/Contrast-Therapy.html"] },
  sauna: { name: "Sauna", path: "/sauna.html", aliases: ["/sauna", "/sauna.html"] },
  redLight: { name: "Red light therapy", path: "/red_light.html", aliases: ["/red_light", "/red_light.html"] },
  salt: { name: "Halotherapy", path: "/halotherapy.html", aliases: ["/halotherapy", "/halotherapy.html"] },
};

const bookingOffers = {
  float_60: { name: "60-minute float", path: "/float.html", items: ["60 Minute Float"] },
  contrast: { name: "Contrast therapy", path: "/contrast-therapy", items: ["Contrast Therapy"] },
  sauna_red_light: { name: "Sauna + Red Light", path: "/red_light.html#bundle", items: ["30 Minute Sauna", "Red Light Therapy"] },
};
export const BOOKING_BUTTONS = Object.fromEntries(Object.entries(bookingOffers).map(([id, { name, path }]) => [id, { name, path }]));

const steps = {
  booking: ["clicked", "continued", "checkout", "confirmed"],
  retail: ["bag", "clicked", "payment"],
};
const serviceKeys = ["views", "clicks", "confirmed"];
const routeEntries = Object.entries(SERVICES).flatMap(([id, { aliases }]) => aliases.map((path) => [path, id]));
const serviceByPath = new Map(routeEntries);
const count = (value) => Number.isSafeInteger(value) && value >= 0 && value <= 100_000_000;
const only = (value, keys) => value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).every((key) => keys.includes(key));
const fail = () => { throw new ShopError("Use only verified service and website journey totals."); };

function validSteps(values, keys) {
  if (!only(values, keys)) return false;
  const supplied = keys.filter((key) => Object.hasOwn(values, key));
  return supplied.length > 0 && supplied.every((key, index) => key === keys[index] && count(values[key]) &&
    (!index || values[key] <= values[keys[index - 1]]));
}

export function cleanJourney(journey) {
  if (!only(journey, ["services", "booking", "retail", "retailMobile", "bookingButtons"])) fail();
  const out = {};
  if (journey.services !== undefined) {
    if (!only(journey.services, Object.keys(SERVICES)) || !Object.keys(journey.services).length) fail();
    out.services = Object.fromEntries(Object.entries(journey.services).map(([id, values]) => {
      if (!only(values, serviceKeys) || !Object.keys(values).length || !Object.values(values).every(count)) fail();
      return [id, { ...values }];
    }));
  }
  for (const [name, keys] of Object.entries({ ...steps, retailMobile: steps.retail })) {
    if (journey[name] === undefined) continue;
    const values = journey[name];
    if (!validSteps(values, keys)) fail();
    out[name] = { ...values };
  }
  if (journey.bookingButtons !== undefined) {
    if (!only(journey.bookingButtons, Object.keys(bookingOffers)) || !Object.keys(journey.bookingButtons).length) fail();
    out.bookingButtons = Object.fromEntries(Object.entries(journey.bookingButtons).map(([id, row]) => {
      if (!only(row, ["clicks", "path"]) || !Object.keys(row).length ||
          ("clicks" in row && !count(row.clicks)) || ("path" in row && !validSteps(row.path, steps.booking))) fail();
      return [id, { ...row, ...(row.path ? { path: { ...row.path } } : {}) }];
    }));
  }
  return out;
}

export function mergeJourney(previous, incoming, keepPrevious) {
  if (!incoming) return previous;
  const merged = keepPrevious ? { ...incoming, ...previous } : { ...previous, ...incoming };
  if (incoming.services) {
    merged.services = { ...previous?.services };
    for (const [id, row] of Object.entries(incoming.services)) {
      const older = previous?.services?.[id];
      merged.services[id] = keepPrevious ? { ...row, ...older } : { ...older, ...row };
    }
  }
  if (incoming.bookingButtons) {
    merged.bookingButtons = { ...previous?.bookingButtons };
    for (const [id, row] of Object.entries(incoming.bookingButtons)) {
      const old = previous?.bookingButtons?.[id] || {};
      const earlier = Object.keys(old.path || {}).length;
      const recent = Object.keys(row.path || {}).length;
      const path = earlier && (keepPrevious || earlier > recent) ? old.path : row.path;
      merged.bookingButtons[id] = { ...(keepPrevious ? { ...row, ...old } : { ...old, ...row }), ...(path ? { path } : {}) };
    }
  }
  return merged;
}

const clauses = (...expressions) => ({ andGroup: { expressions } });
const inList = (fieldName, values) => ({ filter: { fieldName, inListFilter: { values, caseSensitive: true } } });
const event = (eventName) => ({ funnelEventFilter: { eventName } });
const siteHost = { funnelFieldFilter: { fieldName: "hostName", stringFilter: { matchType: "FULL_REGEXP", value: "^(www\\.)?floatarete\\.com$", caseSensitive: false } } };
const siteEvent = (name) => clauses(event(name), siteHost);
const boulevardLocation = { funnelFieldFilter: { fieldName: "customEvent:location_id", stringFilter: {
  matchType: "FULL_REGEXP", value: "^(loc_[a-z0-9_-]{6,80}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$", caseSensitive: false,
} } };
const boulevardEvent = (name) => clauses(event(name), boulevardLocation);
const bookingEvent = (step, id) => `arete_booking_${step}_${id}`;

function boulevardAppointment(name, items) {
  return clauses(boulevardLocation, ...items.map((item) => ({ funnelEventFilter: {
    eventName: name,
    funnelParameterFilterExpression: { funnelParameterFilter: {
      itemParameterName: "item_name",
      stringFilter: { matchType: "EXACT", value: item, caseSensitive: true },
    } },
  } })));
}

function funnel(events) {
  return {
    isOpenFunnel: false,
    steps: events.map(([name, filterExpression], index) => ({
      name, filterExpression, ...(index ? { withinDurationFromPriorStep: "1800s" } : {}),
    })),
  };
}

function funnelValues(report, definition, group = "RESERVED_TOTAL") {
  const table = report?.funnelTable;
  if (!table?.rows?.length || table.metadata?.samplingMetadatas?.length || table.metadata?.subjectToThresholding) return undefined;
  const names = table.dimensionHeaders?.map(({ name }) => name) || [];
  const metric = table.metricHeaders?.findIndex(({ name }) => name === "activeUsers") ?? -1;
  const stepIndex = names.indexOf("funnelStepName");
  const breakdownIndex = names.findIndex((name) => name !== "funnelStepName");
  if (metric < 0 || stepIndex < 0) return undefined;
  const matches = table.rows.filter(({ dimensionValues }) => breakdownIndex < 0 || dimensionValues[breakdownIndex]?.value === group);
  const totals = new Map();
  for (const row of matches) {
    const raw = row.dimensionValues[stepIndex]?.value;
    const name = raw?.replace(/^\d+\.\s*/, "");
    const value = row.metricValues[metric]?.value;
    if (!definition.some(([step]) => step === name) || totals.has(name) || !/^\d+$/.test(value || "") || !count(Number(value))) return undefined;
    totals.set(name, Number(value));
  }
  const values = Object.fromEntries(definition.filter(([name]) => totals.has(name)).map(([name]) => [name, totals.get(name)]));
  const available = Object.keys(values);
  if (!values[definition[0][0]] || available.some((key, index) => key !== definition[index][0] || (index && values[key] > values[available[index - 1]]))) return undefined;
  return values;
}

// Clicks are events. Funnel steps are distinct people in order; the two
// counts are deliberately kept separate. Check the provider's signal for the
// same offer before accepting a zero at either Boulevard step.
export async function collectBookingButtons({ run, runFunnel, metricRows, hostFilter }) {
  const offers = Object.entries(bookingOffers);
  const clickNames = new Map(offers.map(([id]) => [bookingEvent("click", id), id]));
  const readFunnel = async (definition) => {
    try { return funnelValues(await runFunnel({ funnel: funnel(definition) }), definition); }
    catch { return undefined; }
  };
  const paths = offers.map(async ([id, { items }]) => {
    const website = [["clicked", siteEvent(bookingEvent("click", id))], ["continued", siteEvent(bookingEvent("open", id))]];
    const provider = [["checkout", boulevardAppointment("begin_checkout", items)], ["confirmed", boulevardAppointment("purchase", items)]];
    const result = await readFunnel([...website, ...provider]) ?? await readFunnel(website);
    if (!result) return [id, undefined];
    const { checkout, confirmed, ...tracked } = result;
    if (checkout === undefined) return [id, tracked];
    if (checkout === 0) {
      const signal = await readFunnel([provider[0]]);
      return [id, signal?.checkout > 0 ? { ...tracked, checkout } : tracked];
    }
    const signal = confirmed === 0 ? await readFunnel([provider[1]]) : undefined;
    return [id, { ...tracked, checkout, ...(confirmed > 0 || signal?.confirmed > 0 ? { confirmed } : {}) }];
  });
  const clicks = run(["eventCount"], { dimensions: ["eventName"], limit: clickNames.size,
    dimensionFilter: clauses(hostFilter, inList("eventName", [...clickNames.keys()])),
  }).then((report) => metricRows(report, ["eventCount"])).catch(() => []);
  const [rows, ...servicePaths] = await Promise.all([clicks, ...paths]);
  const totals = {};
  for (const row of rows) {
    const id = clickNames.get(row.dimensionValues?.[0]?.value);
    const value = row.metricValues?.[0]?.value;
    if (id && /^\d+$/.test(value || "") && count(Number(value))) totals[id] = { clicks: Number(value) };
  }
  for (const [id, path] of servicePaths) if (path) totals[id] = { ...totals[id], path };
  return totals;
}

// Separate requests keep newly configured or delayed funnel reports from
// blocking the existing website totals. Keep only approved aggregate fields.
export async function collectJourney({ run, runFunnel, metricRows, hostFilter }) {
  const servicePages = inList("pagePath", [...serviceByPath.keys()]);
  const selectServices = clauses(hostFilter, servicePages);
  const bookingEvents = [
    ["clicked", siteEvent("arete_booking_click")],
    ["continued", siteEvent("arete_booking_open")],
  ];
  const bookingComplete = [...bookingEvents,
    ["checkout", boulevardEvent("begin_checkout")],
    ["confirmed", boulevardEvent("purchase")],
  ];
  const retailEvents = [
    ["bag", siteEvent("arete_retail_bag")],
    ["clicked", siteEvent("arete_retail_checkout")],
    ["payment", siteEvent("arete_retail_payment")],
  ];
  const get = (metric, dimensionFilter) => run([metric], { dimensions: ["pagePath"], dimensionFilter, limit: serviceByPath.size });
  const [views, clicks, booking, retail, confirmation] = await Promise.allSettled([
    get("screenPageViews", selectServices).then((report) => metricRows(report, ["screenPageViews"])),
    get("eventCount", clauses(selectServices, inList("eventName", ["arete_booking_click"]))).then((report) => metricRows(report, ["eventCount"])),
    runFunnel({ funnel: funnel(bookingEvents) }),
    runFunnel({ funnel: funnel(retailEvents), funnelBreakdown: { breakdownDimension: { name: "deviceCategory" }, limit: "5" } }),
    runFunnel({
      funnel: funnel(bookingComplete),
      funnelBreakdown: { breakdownDimension: { name: "pagePath" }, limit: "15" },
    }),
  ]);
  const services = {};
  for (const [metric, report] of [["views", views], ["clicks", clicks]]) {
    if (report.status !== "fulfilled" || !report.value.length) continue;
    for (const row of report.value) {
      const id = serviceByPath.get(row.dimensionValues?.[0]?.value);
      const raw = row.metricValues?.[0]?.value;
      if (!id || !/^\d+$/.test(raw || "") || !count(Number(raw))) continue;
      const entry = services[id] ||= {};
      entry[metric] = (entry[metric] || 0) + Number(raw);
    }
  }
  const bookingTotals = booking.status === "fulfilled" ? funnelValues(booking.value, bookingEvents) : undefined;
  const retailTotals = retail.status === "fulfilled" ? funnelValues(retail.value, retailEvents) : undefined;
  const retailMobile = retail.status === "fulfilled" ? funnelValues(retail.value, retailEvents, "mobile") : undefined;
  let bookingPath = bookingTotals;
  if (confirmation.status === "fulfilled" && confirmation.value) {
    const totals = funnelValues(confirmation.value, bookingComplete);
    if (totals?.checkout > 0) {
      const { confirmed, ...opened } = totals;
      bookingPath = confirmed > 0 ? totals : opened;
      for (const [id, { aliases }] of Object.entries(SERVICES)) {
        const counts = aliases.map((route) => funnelValues(confirmation.value, bookingComplete, route)?.confirmed).filter((n) => n > 0);
        // Distinct people cannot be added across URL aliases.
        if (counts.length === 1) {
          (services[id] ||= {}).confirmed = counts[0];
        }
      }
    }
  }
  return {
    ...(Object.keys(services).length ? { services } : {}),
    ...(bookingPath ? { booking: bookingPath } : {}),
    ...(retailTotals ? { retail: retailTotals } : {}),
    ...(retailMobile ? { retailMobile } : {}),
  };
}
