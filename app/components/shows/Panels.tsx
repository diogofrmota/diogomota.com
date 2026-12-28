"use client";
import { UndoToast } from "@/components/common/Undo";
import { Celebrations } from "@/components/trackers/Celebrations";
import { useAppView } from "@/hooks/useAppView";
import { parseTitleKey } from "@/lib/show-types";
import { useLibrary } from "./library";
import { PickTitle } from "./PickTitle";
import { QuickActions } from "./QuickActions";
import { TitleDialog } from "./TitleDialog";

/**
 * Shows' panels, the top one of which is open: a title, its quick actions, or Pick for me.
 * In Shows, and (with its data around them, PanelsHost) on a profile elsewhere.
 */
export function ShowsPanels() {
  const { panels, closePanel } = useAppView();
  const { undo } = useLibrary();
  const top = panels.at(-1);
  const title = top?.startsWith("title:") ? parseTitleKey(top.slice(6)) : null;
  const actions = top?.startsWith("actions:") ? parseTitleKey(top.slice(8)) : null;
  return (
    <>
      {title && <TitleDialog key={top} title={title} onClose={closePanel} />}
      {actions && <QuickActions key={top} title={actions} />}
      {top === "pick" && <PickTitle />}
      <UndoToast undo={undo} />
      <Celebrations />
    </>
  );
}
