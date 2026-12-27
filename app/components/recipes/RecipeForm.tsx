"use client";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ClipboardEvent,
  type FormEvent,
} from "react";
import { newId } from "@/components/common/changes";
import { useOnce } from "@/components/common/form-guards";
import { CloseIcon, PlusIcon } from "@/components/common/icons";
import { useOpenAfterClose } from "@/components/common/OpenAfterClose";
import { DraftNote, Fold, FormFooter } from "@/components/common/parts";
import { Loading, SkeletonRows } from "@/components/common/States";
import { Alert, Button } from "@/components/common/ui";
import { useAppView } from "@/hooks/useAppView";
import {
  allTags,
  fold,
  normalizeSourceUrl,
  normalizeTag,
  normalizeTags,
  recipeLimits,
  sourceHost,
  splitRecipe,
  type ImportedRecipe,
  type Recipe,
  type RecipeChange,
  type RecipeFields,
} from "@/lib/recipe-types";
import { ApiError } from "@/lib/api-request";
import {
  baseUnder,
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
import { NotFound } from "./PutBack";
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
const importedFields = (found: ImportedRecipe) => fieldsOf({ ...found, servings: found.servings ?? undefined });
/** The form as a link filled it in, and where from. */
type Filled = { fields: RecipeDraftFields; from: string; servings: boolean };

/**
 * A recipe's form: New recipe (panel "new"), or Edit recipe (edit:<id>) over its
 * page. What is typed is kept in this browser as it's typed (lib/recipe-draft.ts)
 * until it is saved: closed or loaded again, the form opens with it, and with
 * Start again to do without.
 */
export function RecipeForm({ id, userId }: { id?: string; userId: string }) {
  const { find, recipes, loadError, waiting, hidden } = useRecipes();
  const { closePanel } = useAppView();
  const found = id && !hidden.has(id) ? find(id) : undefined;
  // Deleted by someone while it is open: what is typed stays, over the recipe as it was.
  const [last, setLast] = useState(found);
  if (found && found !== last) setLast(found);
  const recipe = found ?? last;
  const deleted = !!recipe && !found && !!recipes;
  const [busy, setBusy] = useState(false);
  const [goneForGood, setGoneForGood] = useState(false);
  // The server renders the form of a page loaded on it, without the draft: it comes in once hydrated.
  const inBrowser = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  const [attempt, setAttempt] = useState(0);
  const [filled, setFilled] = useState<Filled | null>(null);
  const missing = id && !recipe;
  const form = useId();
  return (
    <Sheet
      title={id ? "Edit recipe" : "New recipe"}
      onClose={closePanel}
      keepTyped
      wide
      foot={
        !missing && (
          <FormFooter
            form={form}
            busy={busy}
            save={!deleted ? "Save" : goneForGood ? "Save as a new recipe" : "Put it back and save"}
          />
        )
      }
    >
      {!missing ? (
        <Fields
          id={form}
          key={`${inBrowser}:${attempt}`}
          recipe={recipe}
          deleted={deleted}
          goneForGood={deleted && goneForGood}
          onGoneForGood={() => setGoneForGood(true)}
          busy={busy}
          onBusy={setBusy}
          userId={userId}
          inBrowser={inBrowser}
          restarted={attempt > 0}
          filled={filled}
          onRestart={(next) => {
            setFilled(next ?? null);
            setAttempt((n) => n + 1);
          }}
        />
      ) : recipes || loadError || waiting ? (
        <NotFound id={id} />
      ) : (
        <Loading label="Loading the recipe…">
          <SkeletonRows rows={5} lines={1} lead={false} />
        </Loading>
      )}
    </Sheet>
  );
}

/** Browsers that don't grow a box with what is typed in it by themselves (field-sizing) have it done for them. */
function grow(form: HTMLFormElement | null) {
  if (!form || CSS.supports("field-sizing", "content")) return;
  for (const box of form.querySelectorAll("textarea")) {
    box.style.height = "auto";
    box.style.height = `${box.scrollHeight + 2}px`;
  }
}

/** What isn't needed to cook from it: under More, open when any of it is filled in, or has something to fix. */
const underMore: readonly Field[] = ["source", "tags", "notes"];

/**
 * The form itself. Title, Serves, Ingredients and Method (one a line), and under More
 * its Tags, Source link and Notes; a new one can be filled in from a link. Someone else changing the
 * same recipe loses nothing, nor do they: what both changed is put together, and
 * where it can't be, Save shows what the recipe says now first. Save checks them as the API does, saves (at once on screen, and
 * when there's a connection on the server), and closes: a new recipe's page
 * then opens, where its photos are added.
 */
function Fields({
  id,
  recipe,
  deleted,
  goneForGood,
  onGoneForGood,
  busy,
  onBusy,
  userId,
  inBrowser,
  restarted,
  filled,
  onRestart,
}: {
  /** The form's, for the Save at the sheet's foot. */
  id: string;
  recipe?: Recipe;
  /** Someone has deleted it meanwhile: Save puts it back first, or makes a new one when the bin hasn't got it either. */
  deleted: boolean;
  goneForGood: boolean;
  onGoneForGood: () => void;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  userId: string;
  inBrowser: boolean;
  /** Shown again by Start again or Import, whose button had the focus. */
  restarted: boolean;
  /** What an import filled it in with. */
  filled: Filled | null;
  onRestart: (filled?: Filled) => void;
}) {
  const { recipes, create, update, restore, reload } = useRecipes();
  const { closePanel } = useAppView();
  const openAfterClose = useOpenAfterClose();
  // The recipe as it was when the form opened, and the draft over it, if there is one.
  const [base] = useState(() => fieldsOf(recipe));
  const [draft] = useState(() => (inBrowser ? readDraft(userId, recipe?.id, base) : null));
  const start = filled?.fields ?? draft?.fields ?? base;
  const [tags, setTags] = useState<string[]>(start.tags);
  const [tagText, setTagText] = useState(start.tagText);
  // Kept here, as More may be folded over them, which takes their fields off the page.
  const [sourceText, setSourceText] = useState(start.source);
  const [notes, setNotes] = useState(start.notes);
  const [more, setMore] = useState(() => !!(start.tags.length || start.tagText || start.source || start.notes));
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  // The fields someone else changed too, in a way that can't be kept beside what is typed here, and what
  // the recipe said in them as that was shown: saved again, what is typed is meant.
  const [clashes, setClashes] = useState<readonly (keyof RecipeFields)[]>(draft?.conflicts ?? []);
  const [seen, setSeen] = useState<RecipeChange>({});
  const [clashed, setClashed] = useState("");
  const [saved, setSaved] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const known = allTags(recipes ?? []);
  // One id for as long as the form is open, and one Save: a double tap is one recipe.
  const [createdId] = useState(newId);
  const once = useOnce();
  const [notPutBack, setNotPutBack] = useState("");
  /** What the boxes said with a whole recipe pasted in one, before it was taken apart: to put back. */
  const [unsplit, setUnsplit] = useState<Pick<RecipeDraftFields, "title" | "ingredients" | "steps"> | null>(null);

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
        source: sourceText,
        notes: notes.replace(/\r\n/g, "\n"),
        tags,
        tagText,
      };
    },
    [tags, tagText, sourceText, notes],
  );
  const keep = useCallback(() => {
    if (form.current) keepDraft(userId, recipeId, typed(form.current), baseUnder(userId, recipeId, base));
  }, [userId, recipeId, base, typed]);
  // What is under More, once it has changed; the other fields as they're typed (onInput).
  useEffect(() => {
    if (inBrowser) keep();
  }, [inBrowser, keep]);
  useEffect(() => grow(form.current), []);
  useEffect(() => {
    if (restarted) form.current?.querySelector<HTMLElement>("[name=title]")?.focus();
  }, [restarted]);

  const title = useFieldError(errors, "title");
  const servings = useFieldError(errors, "servings");
  const ingredients = useFieldError(errors, "ingredients");
  const steps = useFieldError(errors, "steps");
  const source = useFieldError(errors, "source");

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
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
      if (underMore.some((field) => found[field])) setMore(true);
      // The first field that needs fixing, to fix it.
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }

    if (recipe && !goneForGood) {
      // What it was typed over; without the changes that have been refused since.
      const over = baseUnder(userId, recipe.id, base);
      const changed = changedFields(now, over);
      const was = wasOf(changed, { ...readFields(over), ...seen });
      const { conflicts } = mergeRecipe(recipe, was, changed);
      if (conflicts.length) {
        const shown = wasOf(Object.fromEntries(conflicts.map((name) => [name, null])), readFields(fieldsOf(recipe)));
        setSeen({ ...seen, ...shown });
        setClashes([...new Set([...clashes, ...conflicts])]);
        setClashed(conflictText(conflicts));
        if (underMore.some((field) => conflicts.includes(fieldNames[field]))) setMore(true);
        requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[role=alert]")?.scrollIntoView());
        return;
      }
      if (deleted) {
        setNotPutBack("");
        onBusy(true);
        try {
          await restore(recipe.id);
        } catch (err) {
          if (err instanceof ApiError && err.status === 404) {
            onGoneForGood();
            // Or put back by the other person already: then it is there again.
            reload();
          } else setNotPutBack((err as Error).message);
          return;
        } finally {
          onBusy(false);
        }
      }
      return once(() => {
        if (Object.keys(changed).length) update(recipe.id, changed, was);
        done();
      });
    }
    once(() => {
      create({ ...fields, id: createdId, createdAt: new Date().toISOString() });
      openAfterClose(`recipe:${createdId}`);
      done();
    });
  }
  function done() {
    dropDraft(userId, recipe?.id);
    setSaved(true);
    closePanel();
  }

  const box = (name: "title" | "ingredients" | "steps") =>
    form.current!.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement;
  function fillIn(values: Pick<RecipeDraftFields, "title" | "ingredients" | "steps">) {
    for (const name of ["title", "ingredients", "steps"] as const) box(name).value = values[name];
    grow(form.current);
    keep();
  }
  /** What an import found, in what is empty: whether what is typed has left some of it out. */
  function fillEmpty(found: ImportedRecipe): boolean {
    const element = form.current;
    // Closed while the page was being read.
    if (!element) return false;
    const now = typed(element);
    const next = importedFields(found);
    // Nothing typed since the form opened, or since the last import: all of it.
    if (!Object.keys(changedFields(now, filled?.fields ?? base)).length) {
      onReplace(found);
      return false;
    }
    for (const name of ["title", "servings", "ingredients", "steps"] as const)
      if (!now[name].trim()) (element.elements.namedItem(name) as HTMLInputElement).value = next[name];
    if (!now.source.trim()) setSourceText(next.source);
    if (!now.notes.trim()) setNotes(next.notes);
    if (!now.tags.length && !now.tagText.trim()) setTags(next.tags);
    if (next.source || next.notes || next.tags.length) setMore(true);
    grow(element);
    keep();
    const [mine, theirs] = [readFields(now), readFields(next)];
    const empty = (value: unknown) => !value || (Array.isArray(value) && !value.length);
    return (Object.keys(theirs) as (keyof RecipeFields)[]).some(
      (name) =>
        !empty(mine[name]) && !empty(theirs[name]) && JSON.stringify(mine[name]) !== JSON.stringify(theirs[name]),
    );
  }
  const onReplace = (found: ImportedRecipe) =>
    onRestart({
      fields: importedFields(found),
      from: sourceHost(found.sourceUrl ?? ""),
      servings: found.servings !== null,
    });

  /** A whole recipe pasted in the ingredients: its method goes to its own box, when there is nothing in that. */
  function pasted(e: ClipboardEvent<HTMLTextAreaElement>) {
    const text = e.clipboardData.getData("text/plain").replace(/\r\n/g, "\n");
    const parts = splitRecipe(text);
    if (!parts || box("steps").value.trim()) return;
    e.preventDefault();
    const field = e.currentTarget;
    const title = box("title").value;
    const { value, selectionStart: from, selectionEnd: to } = field;
    // With a title there already, the pasted one is a line like the others.
    const lost = title.trim() && parts.title && parts.title !== title.trim();
    field.setRangeText(lost ? `${parts.title}\n${parts.ingredients}` : parts.ingredients, from, to, "end");
    fillIn({ title: title.trim() ? title : parts.title, ingredients: field.value, steps: parts.steps });
    // Its Undo leaves it all where it was pasted.
    setUnsplit({ title, ingredients: value.slice(0, from) + text + value.slice(to), steps: "" });
  }

  const failed = Object.keys(errors).length > 0;
  // Changed on another device since the form opened (not by this Save).
  const changedMeanwhile =
    !!recipe && !deleted && !saved && JSON.stringify(fieldsOf(recipe)) !== JSON.stringify(base) && !draft?.changedSince;
  return (
    <form
      ref={form}
      id={id}
      className={styles.form}
      onSubmit={save}
      onInput={() => {
        grow(form.current);
        keep();
      }}
      noValidate
    >
      {!recipe && <ImportLink onImported={fillEmpty} onReplace={onReplace} />}
      {filled && (
        <div className={styles.filled} role="status">
          <span>
            Filled in from {filled.from}. Check it, then save.
            {!filled.servings && " The page doesn’t say how many it serves: enter that too."}
          </span>
          <Button
            variant="quiet"
            onClick={() => {
              dropDraft(userId);
              onRestart();
            }}
          >
            Start over
          </Button>
        </div>
      )}
      {draft && !filled && (
        <div role="status">
          <DraftNote
            changedSince={!!recipe && draft.changedSince}
            onStartOver={() => {
              dropDraft(userId, recipe?.id);
              onRestart();
            }}
          />
        </div>
      )}
      {changedMeanwhile && (
        <p className={styles.draft} role="status">
          The recipe has just been changed on another device. Save keeps that, and adds what you&rsquo;ve changed here.
        </p>
      )}
      {deleted && !saved && (
        <Alert>
          {goneForGood
            ? "This recipe has been deleted, and isn’t in the bin any more. What you’ve typed is still here: you can save it as a new recipe."
            : "This recipe has been deleted. What you’ve typed is still here: you can put the recipe back and save."}
        </Alert>
      )}
      {notPutBack && <Alert onDismiss={() => setNotPutBack("")}>{notPutBack}</Alert>}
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
            data-autofocus={recipe || restarted ? "" : undefined}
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
            placeholder="e.g. 4"
            defaultValue={start.servings}
            {...servings.props}
          />
          {servings.error}
          <Theirs recipe={recipe} field="servings" clashes={clashes} />
        </label>
      </div>
      {unsplit && (
        <div className={styles.filled} role="status">
          <span>That was a whole recipe: its method went to its own box.</span>
          <Button
            variant="quiet"
            onClick={() => {
              fillIn(unsplit);
              setUnsplit(null);
              box("ingredients").focus();
            }}
          >
            Undo
          </Button>
        </div>
      )}
      <div className={styles.boxes}>
        <label>
          Ingredients
          <span className={styles.hint}>One a line, amount first. “Sauce:” is a heading.</span>
          <textarea
            name="ingredients"
            rows={4}
            defaultValue={start.ingredients}
            placeholder={"200 g flour\n2 eggs\n300 ml milk"}
            onPaste={pasted}
            {...ingredients.props}
          />
          {ingredients.error}
          <Theirs recipe={recipe} field="ingredients" clashes={clashes} />
        </label>
        <label>
          Method
          <span className={styles.hint}>One step a line. Times in it become timers.</span>
          <textarea
            name="steps"
            rows={4}
            defaultValue={start.steps}
            placeholder={"Whisk the flour, eggs and milk.\nRest the batter for 30 minutes."}
            {...steps.props}
          />
          {steps.error}
          <Theirs recipe={recipe} field="steps" clashes={clashes} />
        </label>
      </div>
      <Fold label="More: tags, source and notes" open={more} onToggle={setMore} className={styles.more}>
        <TagPicker
          tags={tags}
          known={known}
          text={tagText}
          error={errors.tags}
          onText={setTagText}
          onChange={setTags}
        />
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
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            placeholder="https://"
            {...source.props}
          />
          {source.error}
          <Theirs recipe={recipe} field="source" clashes={clashes} />
        </label>
        <label>
          Notes
          <textarea
            name="notes"
            rows={3}
            maxLength={recipeLimits.notes}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <Theirs recipe={recipe} field="notes" clashes={clashes} />
        </label>
      </Fold>
    </form>
  );
}
