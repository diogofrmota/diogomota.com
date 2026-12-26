"use client";
import ui from "@/components/common/ui.module.css";
import { memberName } from "@/lib/names";
import type { Group } from "@/lib/group-types";
import { memberStyle } from "./parts/member-color";
import { MemberCircle } from "./parts/MemberCircle";
import styles from "./MemberPicker.module.css";

export { memberName };

/** The first word of someone's name, or their username: what a chip has room for. */
const firstName = (member: Group["members"][number]) => memberName(member).split(/\s+/)[0];

/**
 * Who an event or a task is for (Who?): any combination of the group's
 * members, each a chip with their picture and first name, ringed in their
 * color when chosen. No All: everyone is each of them chosen.
 */
export function MemberPicker({
  legend,
  hideLegend = false,
  name,
  members,
  values,
  onChangeMany,
}: {
  legend: string;
  /** Only for screen readers, where an icon says it. */
  hideLegend?: boolean;
  name: string;
  members: Group["members"];
  multiple: true;
  values: readonly string[];
  onChangeMany: (values: string[]) => void;
}) {
  return (
    <fieldset className={styles.picker}>
      <legend className={hideLegend ? ui.srOnly : styles.legend}>{legend}</legend>
      <div className={styles.options}>
        {members.map((member) => (
          <label key={member.id} className={styles.option} title={memberName(member)} style={memberStyle(member.color)}>
            <input
              type="checkbox"
              className={styles.input}
              name={name}
              value={member.id}
              checked={values.includes(member.id)}
              onChange={() =>
                onChangeMany(
                  values.includes(member.id) ? values.filter((id) => id !== member.id) : [...values, member.id],
                )
              }
            />
            <MemberCircle member={member} />
            <span className={styles.name} aria-hidden="true">
              {firstName(member)}
            </span>
            <span className={ui.srOnly}>{memberName(member)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
