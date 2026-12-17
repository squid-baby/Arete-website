import test from "node:test";
import assert from "node:assert/strict";
import { noticeDay } from "../holiday-hours.js";

test("holiday hours appear once a day through Dec 27 in Carrboro", () => {
  assert.equal(noticeDay(new Date("2026-12-17T04:59Z")), null);
  assert.equal(noticeDay(new Date("2026-12-17T05:00Z")), "2026-12-17");
  assert.equal(noticeDay(new Date("2026-12-18T04:59Z"), "2026-12-17"), null);
  assert.equal(noticeDay(new Date("2026-12-18T05:00Z"), "2026-12-17"), "2026-12-18");
  assert.equal(noticeDay(new Date("2026-12-28T04:59Z")), "2026-12-27");
  assert.equal(noticeDay(new Date("2026-12-28T05:00Z")), null);
});
