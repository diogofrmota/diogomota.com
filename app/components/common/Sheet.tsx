"use client";
import { useId } from "react";
import { Dialog } from "./Dialog";
import { CloseIcon } from "./icons";
import sheet from "./Sheet.module.css";

export type SheetProps = {
  title: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
  /** A form: a tap outside doesn't close it once something was typed (Dialog). */
  keepTyped?: boolean;
  /**
   * What is always in sight at the bottom, the rest scrolling above it: the main
   * button (FormFooter with the form's id, or a Button variant="go").
   */
  foot?: React.ReactNode;
  /** The whole screen, on any screen: cook mode. */
  full?: boolean;
  children: React.ReactNode;
};

const none: Readonly<Record<string, string | undefined>> = {};
const classes = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

/**
 * Shared sheet markup and styles (Sheet.module.css); the caller's CSS module
 * adds its own to them: dialog, wide, dialogBody, dialogHeader and dialogFoot.
 * The focus starts on the title, unless something is marked data-autofocus.
 */
export function Sheet({
  title,
  onClose,
  wide = false,
  keepTyped,
  foot,
  full = false,
  children,
  styles = none,
}: SheetProps & { styles?: Readonly<Record<string, string | undefined>> }) {
  const heading = useId();
  return (
    <Dialog
      className={classes(sheet.dialog, styles.dialog, wide && sheet.wide, wide && styles.wide)}
      aria-labelledby={heading}
      keepTyped={keepTyped}
      kind={full ? "full" : "dialog"}
      onClose={onClose}
    >
      <div className={classes(sheet.body, styles.dialogBody)}>
        <div className={classes(sheet.header, styles.dialogHeader)}>
          <h2 id={heading}>{title}</h2>
          <button type="button" className={sheet.close} aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        {children}
      </div>
      {foot && (
        <div className={classes(sheet.foot, styles.dialogFoot)} data-foot="">
          {foot}
        </div>
      )}
    </Dialog>
  );
}
