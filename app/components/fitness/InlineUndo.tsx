"use client";
import type { ReactNode } from "react";
import { InlineUndo as CommonInlineUndo } from "@/components/common/InlineUndo";
import { useFitness } from "./fitness-data";

export { useUndoInPlace } from "@/components/common/InlineUndo";

/** Fitness's Undo, beside what was changed (components/common/InlineUndo.tsx). */
export function InlineUndo({ id, children }: { id: string; children: ReactNode }) {
  const { undo } = useFitness();
  return (
    <CommonInlineUndo undo={undo} id={id}>
      {children}
    </CommonInlineUndo>
  );
}
