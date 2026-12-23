// Clock times in any time zone, as calendar files write them (lib/ics.ts). A clock
// time ("wall") is a number: the instant it would be if the zone were UTC.

const formatters = new Map<string, Intl.DateTimeFormat | null>();
function formatterOf(zone: string): Intl.DateTimeFormat | null {
  let formatter = formatters.get(zone);
  if (formatter === undefined) {
    try {
      formatter = new Intl.DateTimeFormat("en-GB", {
        timeZone: zone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      });
    } catch {
      formatter = null;
    }
    // Names come from other people's files: not kept without end.
    if (formatters.size > 1000) formatters.clear();
    formatters.set(zone, formatter);
  }
  return formatter;
}

/** Whether this is a zone's own name ("Europe/Lisbon"). */
export const isZone = (zone: string): boolean => !!zone && formatterOf(zone) !== null;

/** What a clock in the zone shows at an instant. */
export function wallIn(zone: string, instant: number): number {
  const parts: Record<string, string> = {};
  for (const { type, value } of formatterOf(zone)!.formatToParts(instant)) parts[type] = value;
  return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
}
const quarter = 15 * 60_000;
/** Since then, clocks have only changed on a quarter of an hour. */
const quartersSince = Date.UTC(1973, 0, 1);
const offsets = new Map<string, number>();
/**
 * How far a zone's clocks are from UTC at an instant, in milliseconds. Kept for each quarter
 * of an hour: asking Intl is slow, and a calendar's repeating events ask thousands of times.
 */
export function offsetAt(zone: string, instant: number): number {
  const read = () => wallIn(zone, instant) - Math.floor(instant / 1000) * 1000;
  if (!(instant >= quartersSince)) return read();
  const key = `${zone} ${Math.floor(instant / quarter)}`;
  let offset = offsets.get(key);
  if (offset === undefined) {
    offset = read();
    if (offsets.size >= 100_000) offsets.clear();
    offsets.set(key, offset);
  }
  return offset;
}

/**
 * The instant of a clock time in a zone. One there twice (the clocks go back) is
 * the first; one that isn't there (they go forward) is as if they hadn't yet
 * (RFC 5545, 3.3.5).
 */
export function instantIn(zone: string, wall: number): number {
  const before = offsetAt(zone, wall - 86_400_000);
  if (offsetAt(zone, wall - before) === before) return wall - before;
  const after = offsetAt(zone, wall + 86_400_000);
  return offsetAt(zone, wall - after) === after ? wall - after : wall - before;
}

/** Windows' names for the zones, which Outlook and Exchange write. */
export const windowsZones: Readonly<Record<string, string>> = {
  "GMT Standard Time": "Europe/London",
  "Greenwich Standard Time": "Atlantic/Reykjavik",
  UTC: "UTC",
  "W. Europe Standard Time": "Europe/Berlin",
  "Central Europe Standard Time": "Europe/Budapest",
  "Romance Standard Time": "Europe/Paris",
  "Central European Standard Time": "Europe/Warsaw",
  "W. Central Africa Standard Time": "Africa/Lagos",
  "Azores Standard Time": "Atlantic/Azores",
  "Cape Verde Standard Time": "Atlantic/Cape_Verde",
  "Morocco Standard Time": "Africa/Casablanca",
  "GTB Standard Time": "Europe/Bucharest",
  "FLE Standard Time": "Europe/Kiev",
  "E. Europe Standard Time": "Europe/Chisinau",
  "Kaliningrad Standard Time": "Europe/Kaliningrad",
  "South Africa Standard Time": "Africa/Johannesburg",
  "Namibia Standard Time": "Africa/Windhoek",
  "Egypt Standard Time": "Africa/Cairo",
  "Israel Standard Time": "Asia/Jerusalem",
  "Middle East Standard Time": "Asia/Beirut",
  "Jordan Standard Time": "Asia/Amman",
  "Turkey Standard Time": "Europe/Istanbul",
  "Russian Standard Time": "Europe/Moscow",
  "Belarus Standard Time": "Europe/Minsk",
  "Arab Standard Time": "Asia/Riyadh",
  "Arabic Standard Time": "Asia/Baghdad",
  "E. Africa Standard Time": "Africa/Nairobi",
  "Iran Standard Time": "Asia/Tehran",
  "Arabian Standard Time": "Asia/Dubai",
  "Azerbaijan Standard Time": "Asia/Baku",
  "Georgian Standard Time": "Asia/Tbilisi",
  "Afghanistan Standard Time": "Asia/Kabul",
  "Pakistan Standard Time": "Asia/Karachi",
  "West Asia Standard Time": "Asia/Tashkent",
  "India Standard Time": "Asia/Kolkata",
  "Sri Lanka Standard Time": "Asia/Colombo",
  "Nepal Standard Time": "Asia/Kathmandu",
  "Bangladesh Standard Time": "Asia/Dhaka",
  "SE Asia Standard Time": "Asia/Bangkok",
  "China Standard Time": "Asia/Shanghai",
  "Singapore Standard Time": "Asia/Singapore",
  "Taipei Standard Time": "Asia/Taipei",
  "W. Australia Standard Time": "Australia/Perth",
  "Tokyo Standard Time": "Asia/Tokyo",
  "Korea Standard Time": "Asia/Seoul",
  "Cen. Australia Standard Time": "Australia/Adelaide",
  "AUS Central Standard Time": "Australia/Darwin",
  "E. Australia Standard Time": "Australia/Brisbane",
  "AUS Eastern Standard Time": "Australia/Sydney",
  "New Zealand Standard Time": "Pacific/Auckland",
  "Newfoundland Standard Time": "America/St_Johns",
  "Atlantic Standard Time": "America/Halifax",
  "SA Western Standard Time": "America/La_Paz",
  "Venezuela Standard Time": "America/Caracas",
  "Pacific SA Standard Time": "America/Santiago",
  "E. South America Standard Time": "America/Sao_Paulo",
  "SA Eastern Standard Time": "America/Cayenne",
  "Argentina Standard Time": "America/Argentina/Buenos_Aires",
  "Montevideo Standard Time": "America/Montevideo",
  "Eastern Standard Time": "America/New_York",
  "US Eastern Standard Time": "America/Indiana/Indianapolis",
  "SA Pacific Standard Time": "America/Bogota",
  "Central Standard Time": "America/Chicago",
  "Central America Standard Time": "America/Guatemala",
  "Central Standard Time (Mexico)": "America/Mexico_City",
  "Canada Central Standard Time": "America/Regina",
  "Mountain Standard Time": "America/Denver",
  "US Mountain Standard Time": "America/Phoenix",
  "Pacific Standard Time": "America/Los_Angeles",
  "Alaskan Standard Time": "America/Anchorage",
  "Hawaiian Standard Time": "Pacific/Honolulu",
};

/**
 * A zone with these offsets from UTC (minutes), the lower and the higher of its
 * winter and summer: for one whose name a file made up ("Customized Time Zone")
 * but describes.
 */
export function zoneWithOffsets(low: number, high: number): string | null {
  const year = new Date().getUTCFullYear();
  const [january, july] = [Date.UTC(year, 0, 15), Date.UTC(year, 6, 15)];
  for (const zone of ["Europe/Lisbon", ...Object.values(windowsZones)]) {
    const offsets = [offsetAt(zone, january) / 60_000, offsetAt(zone, july) / 60_000];
    if (Math.min(...offsets) === low && Math.max(...offsets) === high) return zone;
  }
  return null;
}
