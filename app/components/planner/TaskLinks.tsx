import { ExternalIcon } from "@/components/common/icons";
import { linkParts } from "@/lib/linkify";
import styles from "./Tasks.module.css";

/** A row has room for a few. */
const most = 3;

/**
 * The links in a task's title and notes, each to tap, apart from the text: a tap
 * on the text still opens the task, and a link in it would be too small for a finger.
 */
export function TaskLinks({ title, notes }: { title: string; notes: string }) {
  const links = new Map(linkParts(`${title}\n${notes}`).flatMap(({ text, href }) => (href ? [[href, text]] : [])));
  if (!links.size) return null;
  return (
    <span className={styles.links}>
      {[...links].slice(0, most).map(([href, text]) => (
        <a key={href} href={href} target="_blank" rel="noopener noreferrer nofollow">
          <ExternalIcon />
          <span>{text.replace(/^https?:\/\/(www\.)?/i, "")}</span>
        </a>
      ))}
    </span>
  );
}
