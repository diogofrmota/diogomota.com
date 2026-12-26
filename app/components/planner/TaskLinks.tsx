import { ExternalIcon } from "@/components/common/icons";
import { linkParts } from "@/lib/linkify";
import styles from "./TaskItem.module.css";

/**
 * The links in a task's title and notes, `most` of them, each to tap, apart from the
 * text: a tap on the text still opens the task, and a link in it would be too small for
 * a finger. By their site alone: an address says little in a row.
 */
export function TaskLinks({ title, notes, most }: { title: string; notes: string; most: number }) {
  const links = new Map(linkParts(`${title}\n${notes}`).flatMap(({ text, href }) => (href ? [[href, text]] : [])));
  return [...links].slice(0, most).map(([href, text]) => (
    <a key={href} className={styles.link} href={href} title={text} target="_blank" rel="noopener noreferrer nofollow">
      <ExternalIcon />
      <span>{new URL(href).hostname.replace(/^www\./, "")}</span>
    </a>
  ));
}
