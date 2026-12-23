import type { ReactNode } from "react";

// Links written in a text (a task's title or notes, an event's place or note), as
// links to tap. Only http and https: nothing a browser would run.

export type TextPart = { text: string; href?: string };

// From http://, https:// or www. up to a space, a quote or a < or >.
const link = /(?<![\p{L}\p{N}@/])(?:https?:\/\/|www\.)[^\s<>"“”]+/giu;

/** What ends the sentence, not the link: "(see www.a.pt)." is www.a.pt. A ) stays when the link has its (. */
function withoutEnd(text: string): string {
  // Counted once: a note can be 10,000 of them.
  let unmatched = text.split(")").length - text.split("(").length;
  for (let end = text.length; ; end--) {
    const last = text[end - 1];
    if (last === ")" && unmatched > 0) unmatched--;
    else if (!/[.,;:!?'’*_\]}]/.test(last)) return text.slice(0, end);
  }
}

/** The address a link written by hand means, or null for one that isn't http(s) to a site. */
export function safeLink(text: string): string | null {
  const typed = text.trim();
  const address = /^[a-z][a-z\d+.-]*:/i.test(typed) && !/^[^/:]+:\d/.test(typed) ? typed : `https://${typed}`;
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  // A site has a dot in its name; and no name and password, which hide where a link goes.
  const isSite = /\.[^.]/.test(url.hostname) && !url.username && !url.password;
  return /^https?:$/.test(url.protocol) && isSite ? url.href : null;
}

/** The text, cut into what is a link and what isn't. */
export function linkParts(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let at = 0;
  for (const match of text.matchAll(link)) {
    const found = withoutEnd(match[0]);
    const href = safeLink(found);
    if (!href) continue;
    if (match.index > at) parts.push({ text: text.slice(at, match.index) });
    parts.push({ text: found, href });
    at = match.index + found.length;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}

/** Whether there is a link in it: a text without one needs nothing around it. */
export const hasLink = (text: string) => linkParts(text).some((part) => part.href);

/**
 * The text with its links to tap, each in a new tab. Not inside a button or another
 * link. Its line breaks are the caller's to keep (white-space: pre-wrap), as is
 * breaking a long link (overflow-wrap: anywhere).
 */
export function Linked({ text }: { text: string }): ReactNode {
  return linkParts(text).map((part, i) =>
    part.href ? (
      <a key={i} href={part.href} target="_blank" rel="noopener noreferrer nofollow">
        {part.text}
      </a>
    ) : (
      part.text
    ),
  );
}
