"use client";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { CloseIcon, PlusIcon } from "@/components/common/icons";
import { useOpenAfterClose } from "@/components/common/OpenAfterClose";
import { Spinner } from "@/components/common/Spinner";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import {
  allTags,
  fold,
  normalizeSourceUrl,
  normalizeTag,
  normalizeTags,
  recipeLimits,
  sourceHost,
  type Recipe,
  type RecipeChange,
  type RecipeFields,
} from "@/lib/recipe-types";
import {
  changedFields,
  dropDraft,
  fieldNames,
  fieldsOf,
  keepDraft,
  readDraft,
  readFields,
  wasOf,
  type RecipeDraftFields,
} from "@/lib/recipe-draft";
import { conflictText, mergeRecipe } from "@/lib/recipe-merge";
import { ImportLink } from "./ImportLink";
import { useRecipes } from "./recipes-data";
import { Sheet } from "./Sheet";
import styles from "./Recipes.module.css";

type Field = "title" | "servings" | "ingredients" | "steps" | "source" | "tags" | "notes";

/**
 * Tags: the recipe's, each with × to take it off; a field to type a new one
 * (Enter or a comma adds it); and the user's other tags, a tap away.
 */
function TagPicker({
  tags,
  known,
  text,
  error,
  onText,
  onChange,
}: {
  tags: string[];
  known: string[];
  text: string;
  error?: string;
  onText: (text: string) => void;
  onChange: (tags: string[]) => void;
}) {
  const id = useId();
  const others = known.filter((tag) => !tags.some((t) => fold(t) === fold(tag)));
  const full = tags.length >= recipeLimits.tags;
  function add() {
    const tag = normalizeTag(text);
    if (tag && !full) onChange(normalizeTags([...tags, tag]));
    onText("");
  }
  return (
    <fieldset className={styles.tagPicker} aria-describedby={error ? `${id}-error` : undefined}>
      <legend>Tags</legend>
      {tags.length > 0 && (
        <ul className={styles.chosenTags}>
          {tags.map((tag) => (
            <li key={tag}>
              <button
                type="button"
                aria-label={`Remove the tag ${tag}`}
                onClick={() => onChange(tags.filter((t) => t !== tag))}
              >
                {tag}
                <CloseIcon />
              </button>
            </li>
          ))}
        </ul>
      )}
      <span className={styles.inputRow}>
        <input
          id={`${id}-new`}
          aria-label="New tag"
          aria-invalid={!!error || undefined}
          value={text}
          placeholder={full ? `Up to ${recipeLimits.tags} tags` : "Add a tag, like Dinner"}
          disabled={full}
          maxLength={recipeLimits.tag}
          autoComplete="off"
          enterKeyHint="done"
          onChange={(e) => {
            // A comma ends a tag, as Enter does (several typed or pasted at once).
            const parts = e.target.value.split(",");
            if (parts.length > 1) {
              onChange(normalizeTags([...tags, ...parts.slice(0, -1)]).slice(0, recipeLimits.tags));
              onText(parts.at(-1)!.trimStart());
            } else onText(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            add();
          }}
        />
        <Button onClick={add} disabled={!text.trim() || full}>
          Add
        </Button>
      </span>
      {error && (
        <p id={`${id}-error`} className={styles.fieldError}>
          {error}
        </p>
      )}
      {others.length > 0 && !full && (
        <div className={styles.knownTags} role="group" aria-label="Your other tags">
          {others.map((tag) => (
            <button key={tag} type="button" onClick={() => onChange([...tags, tag])}>
              <PlusIcon />
              {tag}
            </button>
          ))}
        </div>
      )}
    </fieldset>
  );
}

/** A field's error under it, and what ties it to its field for screen readers. */
function useFieldError(errors: Partial<Record<Field, string>>, field: Field) {
  const id = useId();
  const message = errors[field];
  return {
    props: { "aria-invalid": !!message || undefined, "aria-describedby": message ? id : undefined },
    error: message && (
      <p id={id} className={styles.fieldError}>
        {message}
      </p>
    ),
  };
}

/**
 * Under a field two people changed in ways that can't both be kept: what the
 * recipe says now, to bring into what is typed over it, or not.
 */
function Theirs({
  recipe,
  field,
  clashes,
}: {
  recipe?: Recipe;
  field: Field;
  clashes: readonly (keyof RecipeFields)[];
}) {
  if (!recipe || !clashes.includes(fieldNames[field])) return null;
  const now = fieldsOf(recipe)[field];
  return (
    <span className={styles.theirs}>
      <strong>The recipe says now:</strong>
      <span>{(Array.isArray(now) ? now.join(", ") : now) || "Nothing"}</span>
    </span>
  );
}

const noSubscription = () => () => {};
/** The form as a link filled it in, and where from. */
type Filled = { fields: RecipeDraftFields; from: string; servings: boolean };

/**
 * A recipe's form: New recipe (panel "new"), or Edit recipe (edit:<id>) over its
 * page. What is typed is kept in this browser as it's typed (lib/recipe-draft.ts)
 * until it is saved: closed or loaded again, the form opens with it, and with
 * Start again to do without.
 */
export function RecipeForm({ id, userId }: { id?: string; userId: string }) {
  const { find, recipes, loadError, hidden } = useRecipes();
  const { closePanel } = useAppView();
  const recipe = id && !hidden.has(id) ? find(id) : undefined;
  // The server renders the form of a page loaded on it, without the draft: it comes in once hydrated.
  const inBrowser = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  const [attempt, setAttempt] = useState(0);
  const [filled, setFilled] = useState<Filled | null>(null);
  const missing = id && !recipe;
  return (
    <Sheet
      title={missing && (recipes || loadError) ? "Recipe not found" : id ? "Edit recipe" : "New recipe"}
      onClose={closePanel}
      keepTyped
    >
      {!missing ? (
        <Fields
          key={`${inBrowser}:${attempt}`}
          recipe={recipe}
          userId={userId}
          inBrowser={inBrowser}
          restarted={attempt > 0}
          filled={filled}
          onRestart={(next) => {
            setFilled(next ?? null);
            setAttempt((n) => n + 1);
          }}
        />
      ) : recipes || loadError ? (
        <p className={ui.muted}>{loadError || "It may have been deleted, on this device or another."}</p>
      ) : (
        <Spinner label="Loading the recipe…" />
      )}
    </Sheet>
  );
}

/**
 * The form itself. Title, Serves, Ingredients and Method (one a line), Tags, Source
 * link and Notes; a new one can be filled in from a link. Someone else changing the
 * same recipe loses nothing, nor do they: what both changed is put together, and
 * where it can't be, Save shows what the recipe says now first. Save checks them as the API does, saves (at once on screen, and
 * when there's a connection on the server), and closes: a new recipe's page
 * then opens, where its photos are added.
 */
function Fields({
  recipe,
  userId,
  inBrowser,
  restarted,
  filled,
  onRestart,
}: {
  recipe?: Recipe;
  userId: string;
  inBrowser: boolean;
  /** Shown again by Start again or Import, whose button had the focus. */
  restarted: boolean;
  /** What an import filled it in with. */
  filled: Filled | null;
  onRestart: (filled?: Filled) => void;
}) {
  const { recipes, create, update } = useRecipes();
  const { closePanel } = useAppView();
  const openAfterClose = useOpenAfterClose();
  // The recipe as it was when the form opened, and the draft over it, if there is one.
  const [base] = useState(() => fieldsOf(recipe));
  const [draft] = useState(() => (inBrowser ? readDraft(userId, recipe?.id, base) : null));
  const start = filled?.fields ?? draft?.fields ?? base;
  const [tags, setTags] = useState<string[]>(start.tags);
  const [tagText, setTagText] = useState(start.tagText);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  // The fields someone else changed too, in a way that can't be kept beside what is typed here, and what
  // the recipe said in them as that was shown: saved again, what is typed is meant.
  const [clashes, setClashes] = useState<readonly (keyof RecipeFields)[]>(draft?.conflicts ?? []);
  const [seen, setSeen] = useState<RecipeChange>({});
  const [clashed, setClashed] = useState("");
  const [saved, setSaved] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const known = allTags(recipes ?? []);

  const recipeId = recipe?.id;
  /** The form as it is typed now. */
  const typed = useCallback(
    (element: HTMLFormElement): RecipeDraftFields => {
      const data = new FormData(element);
      const text = (name: string) => String(data.get(name) ?? "").replace(/\r\n/g, "\n");
      return {
        title: text("title"),
        servings: text("servings"),
        ingredients: text("ingredients"),
        steps: text("steps"),
        source: text("source"),
        notes: text("notes"),
        tags,
        tagText,
      };
    },
    [tags, tagText],
  );
  const keep = useCallback(() => {
    if (form.current) keepDraft(userId, recipeId, typed(form.current), base);
  }, [userId, recipeId, base, typed]);
  // The tags, once they have changed; the other fields as they're typed (onInput).
  useEffect(() => {
    if (inBrowser) keep();
  }, [inBrowser, keep]);
  useEffect(() => {
    if (restarted) form.current?.querySelector<HTMLElement>("[name=title]")?.focus();
  }, [restarted]);

  const title = useFieldError(errors, "title");
  const servings = useFieldError(errors, "servings");
  const ingredients = useFieldError(errors, "ingredients");
  const steps = useFieldError(errors, "steps");
  const source = useFieldError(errors, "source");

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const now = typed(e.currentTarget);
    const fields = readFields(now);
    const found: Partial<Record<Field, string>> = {};
    if (!fields.title) found.title = "Enter a title.";
    else if (fields.title.length > recipeLimits.title)
      found.title = `Keep the title to ${recipeLimits.title} characters.`;
    if (!Number.isInteger(fields.servings) || fields.servings < 1 || fields.servings > recipeLimits.servings)
      found.servings = `Enter how many it serves, from 1 to ${recipeLimits.servings}.`;
    if (fields.ingredients.length > recipeLimits.ingredients)
      found.ingredients = `A recipe can have up to ${recipeLimits.ingredients} ingredients.`;
    else if (fields.ingredients.some((line) => line.length > recipeLimits.ingredient))
      found.ingredients = `Keep each ingredient to ${recipeLimits.ingredient} characters.`;
    if (fields.steps.length > recipeLimits.steps) found.steps = `A recipe can have up to ${recipeLimits.steps} steps.`;
    else if (fields.steps.some((line) => line.length > recipeLimits.step))
      found.steps = `Keep each step to ${recipeLimits.step.toLocaleString("en")} characters.`;
    if (normalizeSourceUrl(now.source) === undefined)
      found.source = "Enter a web link, like https://example.com/recipe, or leave it empty.";
    if (fields.tags.length > recipeLimits.tags) found.tags = `A recipe can have up to ${recipeLimits.tags} tags.`;
    else if (fields.tags.some((tag) => tag.length > recipeLimits.tag))
      found.tags = `Keep each tag to ${recipeLimits.tag} characters.`;
    setErrors(found);
    if (Object.keys(found).length) {
      // The first field that needs fixing, to fix it.
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }

    if (recipe) {
      const changed = changedFields(now, base);
      const was = wasOf(changed, { ...readFields(base), ...seen });
      const { conflicts } = mergeRecipe(recipe, was, changed);
      if (conflicts.length) {
        const shown = wasOf(Object.fromEntries(conflicts.map((name) => [name, null])), readFields(fieldsOf(recipe)));
        setSeen({ ...seen, ...shown });
        setClashes([...new Set([...clashes, ...conflicts])]);
        setClashed(conflictText(conflicts));
        requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[role=alert]")?.scrollIntoView());
        return;
      }
      if (Object.keys(changed).length) update(recipe.id, changed, was);
    } else {
      const newId = crypto.randomUUID();
      create({ ...fields, id: newId, createdAt: new Date().toISOString() });
      openAfterClose(`recipe:${newId}`);
    }
    dropDraft(userId, recipe?.id);
    setSaved(true);
    closePanel();
  }

  const failed = Object.keys(errors).length > 0;
  // Changed on another device since the form opened (not by this Save).
  const changedMeanwhile =
    !!recipe && !saved && JSON.stringify(fieldsOf(recipe)) !== JSON.stringify(base) && !draft?.changedSince;
  return (
    <form ref={form} className={styles.form} onSubmit={save} onInput={keep} noValidate>
      {!recipe && (
        <ImportLink
          typed={() => {
            const now = form.current && typed(form.current);
            const untyped = filled?.fields ?? base;
            return !!now && Object.keys(changedFields(now, untyped)).length > 0;
          }}
          onImported={(found) =>
            onRestart({
              fields: fieldsOf({ ...found, servings: found.servings ?? undefined }),
              from: sourceHost(found.sourceUrl ?? ""),
              servings: found.servings !== null,
            })
          }
        />
      )}
      {filled && (
        <p className={styles.draft} role="status">
          Filled in from {filled.from}. Check it, then save.
          {!filled.servings && " The page doesn’t say how many it serves: enter that too."}{" "}
          <button
            type="button"
            className={styles.inlineLink}
            onClick={() => {
              dropDraft(userId);
              onRestart();
            }}
          >
            Start again
          </button>
        </p>
      )}
      {draft && !filled && (
        <p className={styles.draft} role="status">
          {draft.changedSince
            ? "Your draft from before. The recipe has changed since: check it before you save."
            : "Your draft from before."}{" "}
          <button
            type="button"
            className={styles.inlineLink}
            onClick={() => {
              dropDraft(userId, recipe?.id);
              onRestart();
            }}
          >
            Start again
          </button>
        </p>
      )}
      {changedMeanwhile && (
        <p className={styles.draft} role="status">
          The recipe has just been changed on another device. Save keeps that, and adds what you&rsquo;ve changed here.
        </p>
      )}
      {failed && <Alert>Check the fields marked below.</Alert>}
      {clashed && (
        <Alert>
          {clashed} What it says now is below each. Bring in what you need, then save again: what is in the form is
          kept.
        </Alert>
      )}
      <div className={styles.titleRow}>
        <label>
          Title
          <input
            name="title"
            required
            maxLength={recipeLimits.title}
            defaultValue={start.title}
            autoComplete="off"
            data-autofocus
            {...title.props}
          />
          {title.error}
          <Theirs recipe={recipe} field="title" clashes={clashes} />
        </label>
        <label className={styles.serves}>
          Serves
          <input
            name="servings"
            type="number"
            inputMode="numeric"
            min={1}
            max={recipeLimits.servings}
            step={1}
            required
            defaultValue={start.servings}
            {...servings.props}
          />
          {servings.error}
          <Theirs recipe={recipe} field="servings" clashes={clashes} />
        </label>
      </div>
      <label>
        Ingredients
        <span className={styles.hint}>
          One a line, with its amount first so it scales: 200 g flour. A line ending in a colon is a heading.
        </span>
        <textarea
          name="ingredients"
          rows={8}
          defaultValue={start.ingredients}
          placeholder={"200 g flour\n2 eggs\n300 ml milk"}
          {...ingredients.props}
        />
        {ingredients.error}
        <Theirs recipe={recipe} field="ingredients" clashes={clashes} />
      </label>
      <label>
        Method
        <span className={styles.hint}>One step a line.</span>
        <textarea
          name="steps"
          rows={8}
          defaultValue={start.steps}
          placeholder={"Whisk the flour, eggs and milk.\nRest the batter for 30 minutes."}
          {...steps.props}
        />
        {steps.error}
        <Theirs recipe={recipe} field="steps" clashes={clashes} />
      </label>
      <TagPicker tags={tags} known={known} text={tagText} error={errors.tags} onText={setTagText} onChange={setTags} />
      <label>
        Source link
        <span className={styles.hint}>Where it&rsquo;s from, if it&rsquo;s online.</span>
        <input
          name="source"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={recipeLimits.sourceUrl}
          defaultValue={start.source}
          placeholder="https://"
          {...source.props}
        />
        {source.error}
        <Theirs recipe={recipe} field="source" clashes={clashes} />
      </label>
      <label>
        Notes
        <textarea name="notes" rows={3} maxLength={recipeLimits.notes} defaultValue={start.notes} />
        <Theirs recipe={recipe} field="notes" clashes={clashes} />
      </label>
      {/* No Cancel: the × at the top closes it without saving. */}
      <div className={ui.actions}>
        <Button variant="primary" type="submit">
          Save
        </Button>
      </div>
    </form>
  );
}
