// @vitest-environment node

import { expect, test } from "vitest";
import {
  appleCalendarFileUrl,
  googleCalendarEventUrl
} from "../../src/lib/googleCalendar";

test("Google Calendar link preserves event details and converts offset dates to UTC", () => {
  const url = new URL(googleCalendarEventUrl({
    title: "Hike & picnic",
    description: "Bring water & snacks.",
    location: "City Park, Los Angeles",
    starts_at: "2026-12-12T10:00:00-08:00",
    ends_at: "2026-12-12T12:00:00-08:00"
  }));

  expect(url.pathname).toBe("/calendar/r/eventedit");
  expect(url.searchParams.get("dates")).toBe("20261212T180000Z/20261212T200000Z");
  expect(url.searchParams.get("text")).toBe("Hike & picnic");
  expect(url.searchParams.get("details")).toBe("Bring water & snacks.");
  expect(url.searchParams.get("location")).toBe("City Park, Los Angeles");
});

test("Apple Calendar download contains an event with escaped details", () => {
  const url = appleCalendarFileUrl({
    id: "event-1",
    title: "Hike, picnic; repeat",
    description: "Bring water.\nMeet at the gate.",
    location: "City Park, Los Angeles",
    starts_at: "2026-12-12T10:00:00-08:00",
    ends_at: "2026-12-12T12:00:00-08:00"
  });
  const content = decodeURIComponent(url.split(",", 2)[1]);

  expect(url).toMatch(/^data:text\/calendar;charset=utf-8,/);
  expect(content).toContain("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n");
  expect(content).toContain("UID:sidequest-event-1@gosidequesting.org\r\n");
  expect(content).toContain("DTSTART:20261212T180000Z\r\n");
  expect(content).toContain("DTEND:20261212T200000Z\r\n");
  expect(content).toContain("SUMMARY:Hike\\, picnic\\; repeat\r\n");
  expect(content).toContain("DESCRIPTION:Bring water.\\nMeet at the gate.\r\n");
  expect(content).toContain("LOCATION:City Park\\, Los Angeles\r\n");
  expect(content).toMatch(/DTSTAMP:\d{8}T\d{6}Z\r\n/);
  expect(content).toContain("END:VEVENT\r\nEND:VCALENDAR\r\n");
  expect(content.split("\r\n").every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
});
