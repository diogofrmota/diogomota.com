"use client";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Spinner } from "@/components/common/Spinner";
import { Alert, Button, Confirm, Notice } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { binDays, countOf, type BinnedRecipe } from "@/lib/recipe-types";
import { binKey, recipesRequest, useRecipes } from "./recipes-data";
import { Sheet } from "./Sheet";
import styles from "./Recipes.module.css";

const day = 24 * 60 * 60_000;

/** When it goes for good: "Goes in 3 days". */
function goesIn(deletedAt: string, now: number): string {
  const days = Math.ceil((Date.parse(deletedAt) + binDays * day - now) / day);
  return days <= 1 ? "Goes today" : `Goes in ${days} days`;
}

/**
 * The bin (panel "bin"): the group's deleted recipes, each kept for 30 days with its
 * photos, to restore or to delete for good now. It needs the connection.
 */
export function RecipeBin() {
  const { restore, deleteForGood } = useRecipes();
  const { closePanel } = useAppView();
  const bin = useQuery({
    queryKey: binKey,
    queryFn: ({ signal }) => recipesRequest<BinnedRecipe[]>("/bin", { signal }),
  });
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
            <p className={ui.muted}>The bin is empty.</p>
          )
        ) : (
          !bin.error && <Spinner label="Loading the bin…" />
        )}
      </div>
    </Sheet>
  );
}
