// The server sends UTC timestamps without a zone, which browsers would read as local time.
const utc = (iso: string) => new Date(/Z|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);

const moment = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const date = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});
// For "2026-01-31" day keys, which must not shift with the viewer's zone.
const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });

export const formatMoment = (iso: string | null) => (iso ? moment.format(utc(iso)) : "Unknown");
export const formatDate = (iso: string | null) => (iso ? date.format(utc(iso)) : "Unknown");
export const formatDay = (key: string) => day.format(new Date(key));
