type CalendarEvent = {
  title: string;
  description: string;
  location: string;
  starts_at: string;
  ends_at: string;
};

function calendarDate(value: string): string {
  return new Date(value)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

export function googleCalendarEventUrl(
  event: CalendarEvent
): string {
  const url = new URL(
    "https://calendar.google.com/calendar/r/eventedit"
  );
  url.searchParams.set("action", "TEMPLATE");
  url.searchParams.set(
    "dates",
    `${calendarDate(event.starts_at)}/${calendarDate(event.ends_at)}`
  );
  url.searchParams.set("text", event.title);
  url.searchParams.set("details", event.description);
  url.searchParams.set("location", event.location);
  return url.toString();
}

function escapeCalendarText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function foldCalendarLine(line: string): string {
  let result = "";
  let bytes = 0;
  const encoder = new TextEncoder();
  for (const character of line) {
    const width = encoder.encode(character).length;
    if (bytes + width > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += character;
    bytes += width;
  }
  return result;
}

export function appleCalendarFileUrl(
  event: CalendarEvent & { id: string }
): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SideQuest//Sidequest Events//EN",
    "BEGIN:VEVENT",
    `UID:sidequest-${event.id.replace(/[^a-zA-Z0-9-]/g, "")}@gosidequesting.org`,
    `DTSTAMP:${calendarDate(new Date().toISOString())}`,
    `DTSTART:${calendarDate(event.starts_at)}`,
    `DTEND:${calendarDate(event.ends_at)}`,
    `SUMMARY:${escapeCalendarText(event.title)}`,
    `DESCRIPTION:${escapeCalendarText(event.description)}`,
    `LOCATION:${escapeCalendarText(event.location)}`,
    "END:VEVENT",
    "END:VCALENDAR"
  ];
  const content = `${lines.map(foldCalendarLine).join("\r\n")}\r\n`;
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(content)}`;
}
