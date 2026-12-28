"use client";
import { UndoToast } from "@/components/common/Undo";
import { Celebrations } from "@/components/trackers/Celebrations";
import { useAppView } from "@/hooks/useAppView";
import { parseTitleKey } from "@/lib/show-types";
import { BookActions } from "./BookActions";
import { BookDialog } from "./BookDialog";
import { BookForm } from "./BookForm";
import { useShelves } from "./books-data";
import { PickBook } from "./PickBook";

const catalogIdPattern = /^OL\d+W$/;

/**
 * Books' panels, as Shows': the top one shows. Their ids: "book:<id>",
 * "work:OL…W", "actions:<id>" (not "actions:tv:1396", which is Shows'), "new" and "pick".
 */
export function BooksPanels() {
  const { panels, closePanel } = useAppView();
  const { undo } = useShelves();
  const top = panels.at(-1) ?? "";
  // "book:<id>" is the kind "book" and the id; "new" has no id.
  const [kind, id = ""] = top.split(/:(.*)/);
  return (
    <>
      {kind === "book" && <BookDialog key={top} bookId={id} onClose={closePanel} />}
      {kind === "work" && catalogIdPattern.test(id) && <BookDialog key={top} catalogId={id} onClose={closePanel} />}
      {kind === "actions" && !parseTitleKey(id) && <BookActions key={top} id={id} />}
      {kind === "new" && <BookForm key={top} />}
      {kind === "pick" && <PickBook />}
      <UndoToast undo={undo} />
      <Celebrations />
    </>
  );
}
