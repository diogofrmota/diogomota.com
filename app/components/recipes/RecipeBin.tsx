"use client";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { TrashIcon } from "@/components/common/icons";
import { EmptyNote, Loading, OfflineState, SkeletonRows } from "@/components/common/States";
import { Alert, Button, Confirm, Notice } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { binDays, countOf, goesIn, type BinnedRecipe } from "@/lib/recipe-types";
import { binQuery, useRecipes } from "./recipes-data";
import { Sheet } from "./Sheet";
import styles from "./Recipes.module.css";

/**
 * The bin (panel "bin"): the group's deleted recipes, each kept for 30 days with its
 * photos, to restore or to delete for good now. It needs the connection.
 */
export function RecipeBin() {
  const { restore, deleteForGood } = useRecipes();
  const { closePanel } = useAppView();
  const bin = useQuery(binQuery);
  const [openedAt] = useState(() => Date.now());
  const [busy, setBusy] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [done, setDone] = useState("");
  const [error, setError] = useState("");

  async function run(recipe: BinnedRecipe, what: (id: string) => Promise<void>, said: string) {
    setBusy(recipe.id);
    setError("");
    setDone("");
    try {
      await what(recipe.id);
      setDone(said);
    } catch (err) {
      setError((err as Error).message);
      void bin.refetch();
    } finally {
      setBusy(null);
      setAsking(null);
    }
  }

  return (
    <Sheet title="Bin" onClose={closePanel}>
      <div className={ui.stack}>
        <p className={ui.muted}>Deleted recipes stay here for {binDays} days, with their photos.</p>
        {done && <Notice focus>{done}</Notice>}
        {error && <Alert onDismiss={() => setError("")}>{error}</Alert>}
        {bin.error && !bin.data && <Alert onRetry={() => void bin.refetch()}>{bin.error.message}</Alert>}
        {bin.data ? (
          bin.data.length ? (
            <ul className={styles.bin} aria-label="Deleted recipes">
              {bin.data.map((recipe) => (
                <li key={recipe.id}>
                  <span className={styles.binTitle}>{recipe.title}</span>
                  <span className={styles.binNote}>
                    {goesIn(recipe.deletedAt, openedAt)}
                    {recipe.photos > 0 && ` · ${countOf(recipe.photos, "photo")}`}
                  </span>
                  {asking === recipe.id ? (
                    <Confirm
                      confirmLabel="Delete for good"
                      busy={busy === recipe.id}
                      onConfirm={() => void run(recipe, deleteForGood, `Deleted “${recipe.title}” for good.`)}
                      onCancel={() => setAsking(null)}
                    >
                      Delete “{recipe.title}” for good? It can&rsquo;t be brought back.
                    </Confirm>
                  ) : (
                    <div className={ui.actions}>
                      <Button
                        busy={busy === recipe.id}
                        aria-label={`Restore ${recipe.title}`}
                        onClick={() => void run(recipe, restore, `“${recipe.title}” is back in your recipes.`)}
                      >
                        Restore
                      </Button>
                      <Button
                        variant="remove"
                        disabled={busy === recipe.id}
                        aria-label={`Delete for good: ${recipe.title}`}
                        onClick={() => setAsking(recipe.id)}
                      >
                        Delete for good
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyNote icon={<TrashIcon />}>The bin is empty.</EmptyNote>
          )
        ) : (
          !bin.error &&
          (bin.fetchStatus === "paused" ? (
            <OfflineState what="The bin opens" />
          ) : (
            <Loading label="Loading the bin…">
              <SkeletonRows rows={3} lead={false} />
            </Loading>
          ))
        )}
      </div>
    </Sheet>
  );
}
