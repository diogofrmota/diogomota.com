"use client";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BookIcon } from "@/components/common/icons";
import { EmptyState, FailedState, OfflineState } from "@/components/common/States";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { ApiError } from "@/lib/api-request";
import { binDays } from "@/lib/recipe-types";
import { binQuery, useRecipes } from "./recipes-data";
import styles from "./Recipes.module.css";

/** Restore, for a recipe somebody has deleted, where it is open. */
export function PutBack({ id, main = false }: { id: string; main?: boolean }) {
  const { restore, reload } = useRecipes();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function putBack() {
    setBusy(true);
    setError("");
    try {
      await restore(id);
    } catch (err) {
      // Put back by the other person already, perhaps.
      reload();
      setError(
        err instanceof ApiError && err.status === 404 ? "It isn’t in the bin any more." : (err as Error).message,
      );
    }
    setBusy(false);
  }
  return (
    <>
      <Button variant={main ? "go" : "quiet"} busy={busy} onClick={() => void putBack()}>
        Restore
      </Button>
      {error && <Alert onDismiss={() => setError("")}>{error}</Alert>}
    </>
  );
}

/** Instead of a recipe that isn't there: `why`, Restore when it is in the bin, and the way back to the others. */
export function NotFound({
  id,
  why = "It was deleted, or it belongs to another group.",
}: {
  id: string;
  why?: string;
}) {
  const { recipes, loadError, reload } = useRecipes();
  const { view, setView } = useAppView();
  const bin = useQuery(binQuery);
  const binned = !!recipes && bin.data?.some((recipe) => recipe.id === id);
  return (
    <div className={ui.stack}>
      {recipes ? (
        <EmptyState
          status
          icon={<BookIcon />}
          text="That recipe isn’t there any more."
          hint={binned ? `It was deleted. The bin keeps it for ${binDays} days.` : why}
        />
      ) : loadError ? (
        <FailedState message={loadError} onRetry={reload} />
      ) : (
        <OfflineState what="This recipe loads" />
      )}
      <div className={styles.wayBack}>
        {binned && <PutBack id={id} main />}
        <Button variant="soft" onClick={() => setView(view)}>
          Back to recipes
        </Button>
      </div>
    </div>
  );
}
