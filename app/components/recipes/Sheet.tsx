"use client";
import { Sheet as StyledSheet, type SheetProps } from "@/components/common/Sheet";
import styles from "./Recipes.module.css";
import { Timers } from "./timers";

/**
 * Recipes' sheets. A timer that is over is seen to in whichever is open: it rings
 * there too. (A recipe's page and cook mode have all of them, in feet of their own: `timers`.)
 */
export function Sheet({ foot, timers = true, ...props }: SheetProps & { timers?: boolean }) {
  return (
    <StyledSheet
      {...props}
      styles={styles}
      foot={
        (foot || timers) && (
          <>
            {timers && <Timers overOnly />}
            {foot}
          </>
        )
      }
    />
  );
}
