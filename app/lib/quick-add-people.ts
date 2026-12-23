import { foldText, type Line } from "./quick-add-words";

// Who a line is for: only people named with an @ ("@Rita", "with @João and
// @Ana"), so a present for Rita isn't Rita's to do. A first name will do, or
// more of it where two people share it; its accents and capitals don't matter.

type Member = { id: string; name: string };
type People = { everyone: true } | { everyone: false; ids: string[] } | null;

const everyoneWords = ["everyone", "everybody", "both", "all", "us", "todos", "ambos", "nos"];
const meWords = ["me", "eu", "mim"];
const wordsOf = (name: string) => foldText(name.normalize("NFC")).trim().split(/\s+/).filter(Boolean);

// "Ask @Rita", "a letter to @Rita": what is written makes no sense without the name.
const namesThem = new RegExp(
  `(?:^|\\s)(?:${[
    "ask|tell|call|phone|ring|text|email|message|remind|meet|give|send|pay|help|visit|show|thank|invite",
    "ligar|telefonar|dizer|perguntar|pedir|avisar|ajudar|visitar|convidar|pagar",
    "to|from|of|about|and|by|de|da|do|a|ao|e",
  ].join("|")}) $`,
);

/** What can be written after @ for each member: every start of their name that is nobody else's too. */
function handles(members: readonly Member[]): Map<string, string> {
  const whose = new Map<string, Set<string>>();
  for (const { id, name } of members) {
    const words = wordsOf(name);
    for (let i = 1; i <= words.length; i++) {
      const start = words.slice(0, i).join(" ");
      whose.set(start, (whose.get(start) ?? new Set()).add(id));
    }
  }
  const names = new Map<string, string>();
  for (const [name, ids] of whose) if (ids.size === 1) names.set(name, [...ids][0]);
  // Someone called just "Rita" is @Rita, beside a Rita Silva.
  for (const { id, name } of members) {
    const whole = wordsOf(name).join(" ");
    if (members.filter((other) => wordsOf(other.name).join(" ") === whole).length === 1) names.set(whole, id);
  }
  return names;
}

/** How to name a member after @: as little of their name as says who: "João", or "Maria João" beside a Maria Inês. */
export function mentionOf(member: Member, members: readonly Member[]): string {
  const names = handles(members);
  const words = member.name.trim().split(/\s+/);
  for (let i = 1; i <= words.length; i++) {
    const start = words.slice(0, i).join(" ");
    if (names.get(wordsOf(start).join(" ")) === member.id) return start;
  }
  return member.name;
}

export function findPeople(line: Line, members: readonly Member[], userId: string): People {
  const names = handles(members);
  for (const me of meWords) if (!names.has(me)) names.set(me, userId);
  const everyone = everyoneWords.filter((name) => !names.has(name));
  // The longest first: "@Maria João" isn't @Maria.
  const said = [...names.keys(), ...everyone]
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "[ _-]"))
    .join("|");
  const mention = String.raw`@(?:${said})(?![\p{L}\p{N}]|['’]s(?!\p{L}))`;
  const ids = new Set<string>();
  let all = false;
  line.find(
    "people",
    new RegExp(
      String.raw`(?<![\p{L}\p{N}._%+-])(?:(for|with|com|para)(?: [oa]s?)? )?${mention}(?:(?:, ?| and | ?& ?| e | )${mention})*`,
      "gu",
    ),
    (m, start, end) => {
      for (const [, name] of m[0].matchAll(new RegExp(String.raw`@(${said})(?![\p{L}\p{N}])`, "gu"))) {
        const id = names.get(name.replace(/[_-]/g, " ")) ?? names.get(name);
        if (id) ids.add(id);
        else all = true;
      }
      if (m[1] === "with" || m[1] === "com") ids.add(userId);
      // "Ask @Rita about it", "with @Rita and João": the name is the title's too.
      const others = /^,? (?:and|&|e) (?!@)/.test(line.after(end));
      const alone = !m[1] && namesThem.test(line.before(start));
      return others || alone || !line.ends(end) ? { inTitle: true } : true;
    },
    true,
  );
  if (all) return { everyone: true };
  return ids.size ? { everyone: false, ids: [...ids].sort() } : null;
}
