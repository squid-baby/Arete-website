// The sums on the owners page. Pure functions: numbers in, numbers out.
//
//   money to keep = new money - sales tax and tips - sold for later
//   left over     = money to keep - bills paid
//
// A week without the numbers a sum needs gives null, never a guess.
const DAY = 86400000;
export const PERIOD_DAYS = 30;

export const dayNumber = (date) => Date.parse(`${date}T00:00:00Z`) / DAY;
export const addDays = (date, days) => new Date((dayNumber(date) + days) * DAY).toISOString().slice(0, 10);
// The Monday of the week that holds this date.
export const weekOf = (date) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
// Areté's calendar day, whatever clock the server uses.
export const localDate = (time) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(time);

const known = (value) => Number.isFinite(value);
export function toKeep(numbers = {}) {
  return known(numbers.newMoney) && known(numbers.taxTips) && known(numbers.soldAhead) ? numbers.newMoney - numbers.taxTips - numbers.soldAhead : null;
}
export function leftOver(numbers = {}) {
  const keep = toKeep(numbers);
  return keep === null || !known(numbers.bills) ? null : keep - numbers.bills;
}

// Money to keep that an average week needs, to pay a month's costs and reach
// the target.
export function neededPerWeek(plan) {
  return known(plan?.monthlyCosts) && known(plan?.target) ? Math.round((plan.monthlyCosts + plan.target) * 7 / PERIOD_DAYS) : null;
}

// The two 30-day periods. Weeks start on Monday and periods can start on any
// day, so a week that crosses a border is shared out by its days. A week counts
// from its last day (Sunday) on: half a week is not compared with whole weeks.
export function periods(plan, weeks, today) {
  if (!plan?.start) return [];
  return [0, 1].map((index) => {
    const start = addDays(plan.start, index * PERIOD_DAYS), end = addDays(start, PERIOD_DAYS - 1);
    let left = 0, ownerMoney = 0, daysCounted = 0;
    for (const [monday, week] of Object.entries(weeks)) {
      const days = Math.min(dayNumber(end), dayNumber(monday) + 6) - Math.max(dayNumber(start), dayNumber(monday)) + 1;
      if (days <= 0) continue;
      ownerMoney += (week.numbers.ownerMoney || 0) * days / 7;
      const value = leftOver(week.numbers);
      if (value === null || addDays(monday, 6) > today) continue;
      left += value * days / 7; daysCounted += days;
    }
    const complete = daysCounted === PERIOD_DAYS && today > end;
    return {
      index, start, end, daysCounted, days: PERIOD_DAYS,
      left: daysCounted ? Math.round(left) : null, ownerMoney: Math.round(ownerMoney),
      state: today < start ? "ahead" : complete ? "done" : today > end ? "missing" : "running",
      // The target is for the second period only.
      reached: index === 1 && complete && known(plan.target) ? left >= plan.target : null,
    };
  });
}

// Which week the page opens on: the newest one with numbers and no finished
// round-up, or else the last full week.
export function openingWeek(weeks, today) {
  const waiting = Object.keys(weeks).filter((w) => Object.keys(weeks[w].numbers).length && !weeks[w].finishedAt).sort().pop();
  return waiting || addDays(weekOf(today), -7);
}
