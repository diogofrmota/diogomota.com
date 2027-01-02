import { dateLabel, datePlus, localParts } from "@/lib/calendar";

// A task's dates in words, by today's (YYYY-MM-DD, both).

/** "16 Dec", and its year when that isn't this one. */
export const shortDate = (date: string, today: string) =>
  dateLabel(date, {
    day: "numeric",
    month: "short",
    ...(date.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" }),
  });

/** "Today", "Tomorrow", "16 Dec (Wed)": a row's, as Calendar writes them. */
export function dayText(date: string, today: string) {
  const day = dayTextShort(date, today);
  return date === today || date === datePlus(today, 1) ? day : `${day} (${dateLabel(date, { weekday: "short" })})`;
}

/** The same without the day of the week, where there is little room: "Today", "Tomorrow", "16 Dec". */
export function dayTextShort(date: string, today: string) {
  if (date === today) return "Today";
  if (date === datePlus(today, 1)) return "Tomorrow";
  return shortDate(date, today);
}

/** In a sentence: "Due today", "Due tomorrow", "Due 16 Dec", "Overdue · 12 Dec". */
export function dueText(date: string, today: string, isComplete: boolean) {
  if (date === today) return "Due today";
  if (date === datePlus(today, 1)) return "Due tomorrow";
  const label = shortDate(date, today);
  return date < today && !isComplete ? `Overdue · ${label}` : `Due ${label}`;
}

/** "Done today", "Done yesterday", "Done 16 Dec". */
export function doneText(completedAt: string, today: string) {
  const { date } = localParts(completedAt);
  if (date >= today) return "Done today";
  return date === datePlus(today, -1) ? "Done yesterday" : `Done ${shortDate(date, today)}`;
}
