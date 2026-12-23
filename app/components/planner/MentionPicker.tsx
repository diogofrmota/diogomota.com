import { foldText, mentionOf, type QuickAdd } from "@/lib/quick-add";

type Member = { id: string; name: string };

// An @ being typed at the end, for the people to pick from. A name can have spaces.
const typing = /(?<![\p{L}\p{N}._%+-])@([\p{L}\p{N}][\p{L}\p{N} _-]*|)$/u;

/**
 * In quick add, the people an @ being typed could be (a tap writes the name):
 * who it is for is only read from an @, so typing one shows how. Nothing in a
 * group of one, or once it names someone.
 */
export function MentionPicker({
  text,
  parsed,
  members,
  className,
  onPick,
}: {
  text: string;
  parsed: QuickAdd;
  members: Member[];
  className: string;
  /** The whole line, with the name written. */
  onPick: (text: string) => void;
}) {
  const mention = members.length > 1 ? typing.exec(text) : null;
  const written = text.trimEnd().length;
  if (!mention || parsed.tokens.some((token) => token.kind === "people" && token.end >= written)) return null;
  const started = foldText(mention[1]).trim();
  const names = [...members.map((member) => mentionOf(member, members)), "everyone"].filter((name) =>
    foldText(name).startsWith(started),
  );
  if (!names.length) return null;
  return (
    <div className={className} role="group" aria-label="People for it">
      {names.map((name) => (
        <button key={name} type="button" onClick={() => onPick(`${text.slice(0, mention.index)}@${name} `)}>
          @{name}
        </button>
      ))}
    </div>
  );
}
