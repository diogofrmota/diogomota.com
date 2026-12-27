import formStyles from "@/components/site/Form.module.css";
import { contentsText, type GroupContents } from "@/lib/group-types";

/**
 * Joining a group from one of your own: whether what is in yours comes along (named
 * "bring" in its form). Not unless it is ticked: the others would see it, and your group closes.
 */
export function BringField({ contents, disabled = false }: { contents: GroupContents; disabled?: boolean }) {
  return (
    <label className={formStyles.check}>
      <input type="checkbox" name="bring" disabled={disabled} />
      <span>Move my {contentsText(contents)} there too. Everyone in the group will see them.</span>
    </label>
  );
}
