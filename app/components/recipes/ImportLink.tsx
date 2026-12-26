"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Alert, Button, Confirm } from "@/components/common/ui";
import { normalizeSourceUrl, recipeLimits, sourceHost, type ImportedRecipe } from "@/lib/recipe-types";
import { useRecipes } from "./recipes-data";
import styles from "./Recipes.module.css";

/**
 * At the top of a new recipe's form: a link to a recipe online, which fills the form
 * in to check and save. Reading the page takes a while, in which the form can be
 * typed in: `onImported` fills in only what is empty then, and says whether that left
 * something out. If so, it asks: `onReplace` is the whole of it.
 */
export function ImportLink({
  onImported,
  onReplace,
}: {
  onImported: (recipe: ImportedRecipe) => boolean;
  onReplace: (recipe: ImportedRecipe) => void;
}) {
  const { readPage } = useRecipes();
  const id = useId();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState<ImportedRecipe | null>(null);

  // The form as it is once the page has been read, not as it was at the press.
  const fill = useRef(onImported);
  useEffect(() => {
    fill.current = onImported;
  });

  async function read() {
    setAsking(null);
    setError("");
    if (!normalizeSourceUrl(url)) return setError("Enter a link to a recipe, like https://example.com/recipe.");
    setBusy(true);
    try {
      const recipe = await readPage(url);
      if (fill.current(recipe)) setAsking(recipe);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className={styles.import}>
      <label htmlFor={id}>Import from a link</label>
      <span id={`${id}-hint`} className={styles.hint}>
        It fills in the form, for you to check. Or type yours below.
      </span>
      <span className={styles.inputRow}>
        <input
          id={id}
          value={url}
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={recipeLimits.sourceUrl}
          placeholder="https://"
          enterKeyHint="go"
          data-autofocus
          aria-describedby={`${id}-hint`}
          onChange={(e) => {
            setUrl(e.target.value);
            setAsking(null);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            // Not the form's Save.
            e.preventDefault();
            if (!busy) void read();
          }}
        />
        <Button onClick={() => void read()} busy={busy} disabled={!url.trim()}>
          {busy ? "Importing…" : "Import"}
        </Button>
      </span>
      {asking && (
        <Confirm
          confirmLabel="Replace it"
          cancelLabel="Keep mine"
          onConfirm={() => onReplace(asking)}
          onCancel={() => setAsking(null)}
        >
          What was empty is filled in from {sourceHost(asking.sourceUrl ?? url)}. What you&rsquo;ve typed is kept:
          replace it too?
        </Confirm>
      )}
      {error && <Alert onDismiss={() => setError("")}>{error}</Alert>}
    </div>
  );
}
