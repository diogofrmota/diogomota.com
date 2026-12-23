// Searching and sorting a library in Trackers (components/trackers/LibraryTools.tsx).

/** Text to compare: in any case and without accents ("Memória" is "memoria"). */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Whether every word searched for is in one of these texts (a title, an author); nothing searched for is in all. */
export function matchesSearch(search: string, ...texts: readonly string[]): boolean {
  const all = fold(texts.join(" "));
  return fold(search)
    .split(/\s+/)
    .every((word) => all.includes(word));
}

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
/** In the order of the alphabet, whatever the case and accents, with "2" before "10". */
export const byText = (a: string, b: string) => collator.compare(a, b);
