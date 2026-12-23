import { datePlus } from "./calendar";

// Portugal's national holidays (Código do Trabalho, article 234), worked out here:
// nothing is asked of anyone. Not Carnival, which is each employer's to give, nor
// the towns' own.

/** Easter Sunday of a year (the Gregorian calendar's, by the Meeus/Jones/Butcher method), YYYY-MM-DD. */
export function easter(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export type Holiday = { date: string; name: string };

/** The thirteen of a year, in order. */
export function portugueseHolidays(year: number): Holiday[] {
  const sunday = easter(year);
  return [
    { date: `${year}-01-01`, name: "New Year’s Day" },
    { date: datePlus(sunday, -2), name: "Good Friday" },
    { date: sunday, name: "Easter Sunday" },
    { date: `${year}-04-25`, name: "Freedom Day" },
    { date: `${year}-05-01`, name: "Labour Day" },
    { date: datePlus(sunday, 60), name: "Corpus Christi" },
    { date: `${year}-06-10`, name: "Portugal Day" },
    { date: `${year}-08-15`, name: "Assumption Day" },
    { date: `${year}-10-05`, name: "Republic Day" },
    { date: `${year}-11-01`, name: "All Saints’ Day" },
    { date: `${year}-12-01`, name: "Restoration of Independence" },
    { date: `${year}-12-08`, name: "Immaculate Conception" },
    { date: `${year}-12-25`, name: "Christmas Day" },
  ].sort((a, b) => a.date.localeCompare(b.date));
}
