"use client";
import { ChevronDownIcon } from "@/components/common/icons";
import { Button } from "@/components/common/ui";
import styles from "./Tasks.module.css";

/**
 * Done (3), folded away under a list's (or a board column's) tasks. Its tasks are
 * only on the page while it's open: a list keeps them all, and hundreds would slow
 * every tick. Clear done deletes the ones it shows, with Undo.
 */
export function DoneTasks({
  open,
  onOpen,
  count,
  onClear,
  children,
}: {
  open: boolean;
  onOpen: (open: boolean) => void;
  count: number;
  onClear: () => void;
  children: React.ReactNode;
}) {
  return (
    <details className={styles.done} open={open} onToggle={(e) => onOpen(e.currentTarget.open)}>
      <summary>
        <ChevronDownIcon />
        Done ({count})
      </summary>
      {open && (
        <>
          <div className={styles.clearDone}>
            <Button variant="quiet" onClick={onClear}>
              Clear done
            </Button>
          </div>
          {children}
        </>
      )}
    </details>
  );
}
