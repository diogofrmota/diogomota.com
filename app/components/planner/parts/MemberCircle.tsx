import { Avatar } from "@/components/common/Avatar";
import { UsersIcon } from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import { memberName } from "@/lib/names";
import { memberStyle, togetherStyle, type Member, type People as Who } from "./member-color";
import styles from "./member.module.css";

/** The one scale of a person's sizes: a dot of 10px, then 22, 28 (md, a row's), 36 and 44px. */
export type CircleSize = "dot" | "sm" | "md" | "lg" | "xl";

/**
 * A person: their picture or initials, ringed in their color; at `dot`, only the
 * color. Decorative, for where their name is beside it; with `named`, screen readers
 * get the name from it.
 */
export function MemberCircle({
  member,
  size = "md",
  named = false,
}: {
  member: Member;
  size?: CircleSize;
  named?: boolean;
}) {
  const name = memberName(member);
  return (
    <span className={styles.circle} data-size={size} style={memberStyle(member.color)} title={named ? name : undefined}>
      {size !== "dot" && (
        <Avatar username={member.username} name={member.name} url={member.avatarUrl} className={styles.face} />
      )}
      {named && <span className={ui.srOnly}>{name}</span>}
    </span>
  );
}

/** Everyone in the group, as one: the same two people in the accent wherever it is. */
export function TogetherCircle({ size = "md", named = false }: { size?: CircleSize; named?: boolean }) {
  return (
    <span className={`${styles.circle} ${styles.together}`} data-size={size} style={togetherStyle}>
      {size !== "dot" && <UsersIcon />}
      {named && <span className={ui.srOnly}>Together</span>}
    </span>
  );
}

/**
 * Who a thing is for (peopleOf): Together's one circle, or theirs, `max` of them and
 * how many more. Nothing for nobody. With `named`, their names for screen readers.
 */
export function People({
  who,
  size = "md",
  max = 3,
  named = false,
}: {
  who: Who;
  size?: CircleSize;
  max?: number;
  named?: boolean;
}) {
  if (who.together) return <TogetherCircle size={size} named={named} />;
  if (!who.members.length) return null;
  const more = who.members.length - max;
  return (
    <span className={styles.people}>
      {who.members.slice(0, max).map((member) => (
        <MemberCircle key={member.id} member={member} size={size} />
      ))}
      {more > 0 && (
        <span className={styles.more} aria-hidden="true">
          +{more}
        </span>
      )}
      {named && <span className={ui.srOnly}>{who.members.map(memberName).join(", ")}</span>}
    </span>
  );
}
