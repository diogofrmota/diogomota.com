"use client";
import { useId, useState } from "react";
import { Alert, Button, Confirm } from "@/components/common/ui";
import { normalizeSourceUrl, recipeLimits, type ImportedRecipe } from "@/lib/recipe-types";
import { useRecipes } from "./recipes-data";
import styles from "./Recipes.module.css";

/**
 * At the top of a new recipe's form: a link to a recipe online, which fills the
 * form in to check and save. `typed` says whether that takes the place of
 * something typed, which it asks about first.
 */
export function ImportLink({
  typed,
  onImported,
}: {
  typed: () => boolean;
  onImported: (recipe: ImportedRecipe) => void;
}) {
  const { readPage } = useRecipes();
  const id = useId();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);

  async function read() {
    setAsking(false);
    setError("");
    setBusy(true);
    try {
      onImported(await readPage(url));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  function start() {
    setError("");
    if (!normalizeSourceUrl(url)) setError("Enter a link to a recipe, like https://example.com/recipe.");
    else if (typed()) setAsking(true);
    else void read();
  }

  return (
    <div className={styles.import}>
      <label htmlFor={id}>Import from a link</label>
      <span id={`${id}-hint`} className={styles.hint}>
        Fills in the form from a recipe online, for you to check. Or type yours below.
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
          aria-describedby={`${id}-hint`}
          onChange={(e) => {
            setUrl(e.target.value);
            setAsking(false);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            // Not the form's Save.
            e.preventDefault();
            if (!busy) start();
          }}
        />
        <Button onClick={start} busy={busy} disabled={!url.trim() || asking}>
          {busy ? "Importing…" : "Import"}
        </Button>
      </span>
      {asking && (
        <Confirm confirmLabel="Replace it" onConfirm={() => void read()} onCancel={() => setAsking(false)}>
          This takes the place of what you&rsquo;ve typed below.
        </Confirm>
      )}
      {error && <Alert onDismiss={() => setError("")}>{error}</Alert>}
    </div>
  );
}
