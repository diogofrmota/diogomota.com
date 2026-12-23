// npm run check:migrations (CI runs it): migrations only expand the schema in the
// release that needs the change, and contract it a release later.
//
// deploy.sh applies a release's migrations while the previous release is still
// serving, and a rollback runs an older image on the current schema. So a
// migration must not take away what the previous release still reads or writes
// (a column, a table, a default), nor refuse what it still writes (NOT NULL, a
// new CHECK or UNIQUE). Those go in a later migration, once no deployed image
// needs the old way, and say so in a comment:
//
//   -- contract: events.notes, unread since v1.2.0
//
// The version is the oldest one that can run on the result: deploy.sh reads it
// from here and refuses a rollback to an older one (docs/operations.md).
//
// Some changes only look like that: a CHECK dropped and added again to allow one
// more value, say. Write why right above that statement, and it is let through:
//
//   -- safe: only allows more than before, so what v2.0.29 writes still fits
//   ALTER TABLE ... DROP CONSTRAINT ..., ADD CONSTRAINT ... CHECK (...);
//
// The files up to 014 are older than this rule (012 and 014 dropped columns in
// the same release that stopped using them).

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const lastBeforeRule = 14;

// Deployed before the checker knew to ask, and a deployed file isn't edited: what
// it would say of each, and why that was fine.
const reviewed = {
  "029_couples_groups.sql":
    "it drops two foreign keys and adds the same ones again, changed only in what a deletion does (SET NULL)",
  "031_task_assignee_trigger.sql":
    "its contract comment names no version; 032's (v2.0.11) is newer than what it needs (v1.2.17)",
};

const name = String.raw`(?:"[^"]+"|[\w$]+)(?:\s*\.\s*(?:"[^"]+"|[\w$]+))?`;

/** A name as Postgres compares it, without its schema: public."Users" is Users, USERS is users. */
function plain(identifier) {
  const last = identifier.match(/"[^"]+"|[\w$]+/g)?.at(-1) ?? "";
  return last.startsWith('"') ? last.slice(1, -1) : last.toLowerCase();
}

/**
 * A file's statements, each as its code (without comments, and with its texts
 * emptied so their words aren't taken for SQL) and the comments in and above it.
 */
export function statements(sql) {
  const found = [];
  let code = "";
  let comments = "";
  let bodies = [];
  const end = () => {
    if (code.trim()) found.push({ code: code.replace(/\s+/g, " ").trim(), comments, bodies });
    if (code.trim()) comments = "";
    code = "";
    bodies = [];
  };
  for (let i = 0; i < sql.length;) {
    const rest = sql.slice(i);
    let match;
    if ((match = rest.match(/^--.*/))) {
      comments += match[0] + "\n";
      code += " ";
    } else if (rest.startsWith("/*")) {
      // They nest in Postgres.
      let depth = 0;
      let j = 0;
      do {
        const open = rest.startsWith("/*", j);
        const close = !open && rest.startsWith("*/", j);
        depth += open ? 1 : close ? -1 : 0;
        j += open || close ? 2 : 1;
      } while (depth && j < rest.length);
      match = [rest.slice(0, j)];
      comments += match[0] + "\n";
      code += " ";
    } else if ((match = rest.match(/^\$(\w*)\$([\s\S]*?)\$\1\$/)) && !/[\w$]$/.test(code)) {
      bodies.push(match[2]);
      code += "''";
    } else if (/[\s(,=]e$/i.test(code) && (match = rest.match(/^'(?:[^'\\]|\\[\s\S]|'')*'/))) code += "''";
    else if ((match = rest.match(/^'(?:[^']|'')*'/))) code += "''";
    else if ((match = rest.match(/^"[^"]*"/))) code += match[0];
    else if (rest[0] === ";") {
      match = [";"];
      end();
    } else {
      match = [rest[0]];
      code += rest[0];
    }
    i += match[0].length;
  }
  end();
  return found;
}

/** What is between the commas outside brackets: an ALTER TABLE's actions, an index's columns. */
function commaParts(text) {
  const parts = [""];
  let depth = 0;
  for (const char of text) {
    if (char === "(") depth++;
    if (char === ")") depth--;
    if (char === "," && depth === 0) parts.push("");
    else parts[parts.length - 1] += char;
  }
  return parts.map((part) => part.trim());
}

/**
 * What a file takes away from, or newly asks of, the previous release: one
 * phrase for each. `uniqueIndexes` has the names made by the files before it.
 */
function contractions(sql, uniqueIndexes) {
  const created = new Set(); // "table users", "index users_name_idx", ...
  const empty = new Set(); // "users.nickname": added here without a default, so null in every row
  const found = [];

  const check = ({ code, comments, bodies }, inBlock) => {
    const problems = [];
    let match;
    const say = (what) => problems.push(what);

    // A block's statements are looked at one by one; the words before each
    // (BEGIN, IF ... THEN) are left out.
    if (/^do\b/i.test(code)) {
      for (const body of bodies) {
        for (const inner of statements(body)) {
          const start = inner.code.search(/\b(alter|create|drop|truncate|execute)\s/i);
          if (start >= 0) {
            check({ ...inner, code: inner.code.slice(start), comments: comments + inner.comments }, true);
          }
        }
      }
      return;
    }
    if (inBlock && /^execute\b/i.test(code)) say("runs SQL this check can't read");

    if (
      (match = code.match(
        new RegExp(
          String.raw`^create\s+(?:or\s+replace\s+)?(?:(?:global|local)\s+)?(?:temp(?:orary)?\s+|unlogged\s+|recursive\s+|constraint\s+)?(table|materialized\s+view|view|type|domain|sequence|schema|function|procedure|trigger)\s+(?:if\s+not\s+exists\s+)?(${name})`,
          "i",
        ),
      )) &&
      !/^create\s+or\s+replace\b/i.test(code)
    ) {
      created.add(`${match[1].toLowerCase().replace(/\s+/g, " ")} ${plain(match[2])}`);
    }

    if (
      (match = code.match(
        new RegExp(
          String.raw`^create\s+(unique\s+)?index\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?(?:(${name})\s+)?on\s+(?:only\s+)?(${name})\s*(?:using\s+\w+\s*)?\((.*)$`,
          "i",
        ),
      ))
    ) {
      const [, unique, index, table, rest] = match;
      if (index) created.add(`index ${plain(index)}`);
      if (unique) {
        if (index) uniqueIndexes.add(plain(index));
        if (!created.has(`table ${plain(table)}`) && !onEmpty(table, rest, code)) {
          say(`adds a unique index to ${plain(table)}, which the previous release may write twice to`);
        }
      }
    }

    if (
      (match = code.match(
        /^drop\s+(table|materialized\s+view|view|type|domain|sequence|schema|function|procedure|routine|aggregate|trigger|index|extension|owned|rule|policy)\s+(?:concurrently\s+)?(?:if\s+exists\s+)?(.*)$/i,
      ))
    ) {
      const kind = match[1].toLowerCase().replace(/\s+/g, " ");
      for (const part of commaParts(match[2])) {
        const what = plain(part.match(new RegExp(`^${name}`))?.[0] ?? "");
        if (created.has(`${kind} ${what}`)) continue;
        // An index only makes things faster, unless it keeps rows unique: ON CONFLICT needs that one.
        if (kind === "index" && !uniqueIndexes.has(what)) continue;
        say(`drops the ${kind} ${what}`);
      }
    }

    if (/^truncate\b/i.test(code)) say("empties a table");

    if (
      (match = code.match(
        new RegExp(
          String.raw`^alter\s+(materialized\s+view|view|type|domain|sequence|schema|function|procedure|trigger)\s+(?:if\s+exists\s+)?(${name})(.*)$`,
          "i",
        ),
      )) &&
      !created.has(`${match[1].toLowerCase().replace(/\s+/g, " ")} ${plain(match[2])}`)
    ) {
      const what = `${match[1].toLowerCase()} ${plain(match[2])}`;
      if (/\brename\b/i.test(match[3])) say(`renames the ${what}, or a part of it`);
      if (/\bset\s+schema\b/i.test(match[3])) say(`moves the ${what} to another schema`);
      if (/\b(drop|alter)\s+attribute\b|\badd\s+(constraint|check)\b|\bset\s+not\s+null\b/i.test(match[3])) {
        say(`changes what the ${what} holds`);
      }
    }

    if (
      (match = code.match(
        new RegExp(String.raw`^alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(${name})\s*\*?\s*(.*)$`, "i"),
      )) &&
      !created.has(`table ${plain(match[1])}`)
    ) {
      const table = plain(match[1]);
      for (const action of commaParts(match[2])) alterTable(table, action, code, say);
    }

    const safe = /^\s*(?:--|\/\*)\s*safe:\s*\S.{9,}/im.test(comments);
    if (!safe) found.push(...problems);
  };

  /** Whether a unique key has a column that is null in every row the previous release writes: nulls never clash. */
  function onEmpty(table, columns, code) {
    if (/\bnulls\s+not\s+distinct\b/i.test(code)) return false;
    let depth = 1;
    let end = 0;
    for (; end < columns.length && depth; end++) {
      if (columns[end] === "(") depth++;
      if (columns[end] === ")") depth--;
    }
    return commaParts(columns.slice(0, end - 1)).some(
      // A plain column (with its order, say), not an expression: coalesce(x, 0) isn't null.
      (part) =>
        new RegExp(`^${name}(\\s+\\w+)*$`).test(part) && empty.has(`${plain(table)}.${plain(part.split(" ")[0])}`),
    );
  }

  function alterTable(table, action, code, say) {
    let match;
    if (/^rename\b/i.test(action)) return say(`renames ${table}, or a column or constraint of it`);
    if (/^set\s+schema\b/i.test(action)) return say(`moves ${table} to another schema`);

    if ((match = action.match(new RegExp(String.raw`^drop\s+constraint\s+(?:if\s+exists\s+)?(${name})`, "i")))) {
      // Without a CHECK or a foreign key, everything written before still fits.
      // Without a key, ON CONFLICT fails.
      if (!/_(check\d*|fkey\d*)$/.test(plain(match[1]))) {
        say(`drops the constraint ${plain(match[1])} of ${table}, which ON CONFLICT may need`);
      }
      return;
    }
    if ((match = action.match(new RegExp(String.raw`^drop\s+(?:column\s+)?(?:if\s+exists\s+)?(${name})`, "i")))) {
      if (!empty.has(`${table}.${plain(match[1])}`)) say(`drops the column ${table}.${plain(match[1])}`);
      return;
    }

    if ((match = action.match(new RegExp(String.raw`^alter\s+(?:column\s+)?(${name})\s+(.*)$`, "i")))) {
      const column = `${table}.${plain(match[1])}`;
      const change = match[2];
      if (/^(set\s+data\s+)?type\b/i.test(change)) say(`changes the type of ${column}`);
      if (/^set\s+not\s+null\b/i.test(change)) say(`makes ${column} NOT NULL`);
      if (/^drop\s+(default|identity|expression)\b/i.test(change)) {
        say(`drops the ${change.split(" ")[1].toLowerCase()} of ${column}, which the previous release may leave out`);
      }
      if (/^(add|set)\s+generated\s+always\b/i.test(change)) say(`makes ${column} GENERATED ALWAYS`);
      return;
    }

    // A constraint on its own, with a name or without.
    if (
      (match = action.match(
        new RegExp(
          String.raw`^add\s+(?:constraint\s+${name}\s+)?(check|unique|primary\s+key|foreign\s+key|exclude|not\s+null)\b(.*)$`,
          "i",
        ),
      ))
    ) {
      const kind = match[1].toUpperCase().replace(/\s+/g, " ");
      const columns = match[2].match(/^[^(]*\((.*)$/)?.[1];
      if (kind === "UNIQUE" && columns && onEmpty(table, columns, action)) return;
      // A foreign key is checked for no row that has a null in it.
      if (kind === "FOREIGN KEY" && columns && onEmpty(table, columns, "")) return;
      return say(`adds a ${kind} to ${table}, which may refuse what the previous release writes`);
    }

    if (
      (match = action.match(
        new RegExp(String.raw`^add\s+(?:column\s+)?(?:if\s+not\s+exists\s+)?(${name})\s+(.*)$`, "i"),
      ))
    ) {
      const column = `${table}.${plain(match[1])}`;
      const definition = match[2];
      const filled = /\b(default(?!\s+null\b)|generated|(small|big)?serial)\b/i.test(definition);
      if (/\bnot\s+null\b|\bprimary\s+key\b/i.test(definition) && !filled) {
        say(`adds ${column} NOT NULL without a DEFAULT, so the previous release can't add rows`);
      }
      if (!filled) empty.add(column);
    }
  }

  for (const statement of statements(sql)) check(statement, false);
  return found;
}

/** What is wrong with these migrations (`{ file, sql }`, in order): a line for each problem. */
export function problemsOf(migrations) {
  const problems = [];
  const numbers = new Set();
  const uniqueIndexes = new Set();

  for (const { file, sql } of migrations) {
    const match = file.match(/^(\d{3})_[a-z0-9_]+\.sql$/);
    if (!match) {
      problems.push(`${file}: name it NNN_words.sql (three digits, lowercase words with underscores)`);
      continue;
    }
    const number = Number(match[1]);
    if (numbers.has(number)) problems.push(`${file}: another migration has the number ${match[1]}`);
    numbers.add(number);

    const found = contractions(sql, uniqueIndexes);
    if (number <= lastBeforeRule || Object.hasOwn(reviewed, file)) continue;

    if (/^\s*--\s*contract:/im.test(sql)) {
      // infra/deploy.sh looks for these very words.
      if (!/\bunread\s+(?:--\s*)?since\s+(?:--\s*)?v\d+\.\d+\.\d+\b/i.test(sql)) {
        problems.push(
          `${file}: its "-- contract:" comment names no version. Write "unread since vX.Y.Z", the oldest version that can run on the result: deploy.sh refuses a rollback to an older one.`,
        );
      }
      continue;
    }
    for (const what of found) {
      problems.push(
        `${file}: ${what}. Do that a release after the code stops needing it, with a "-- contract: <what>, unread since vX.Y.Z" comment; or, if the previous release keeps working all the same, write "-- safe: <why>" right above the statement (docs/decisions/0004).`,
      );
    }
  }
  return problems;
}

async function main() {
  const folder = process.env.MIGRATIONS_DIR ?? fileURLToPath(new URL("../../db/migrations/", import.meta.url));
  const files = (await readdir(folder)).filter((file) => file.endsWith(".sql")).sort();
  const migrations = await Promise.all(
    files.map(async (file) => ({ file, sql: await readFile(path.join(folder, file), "utf8") })),
  );
  const problems = problemsOf(migrations);
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  console.log(`${files.length} migrations checked.`);
}

// Run as a command, not when a test imports it.
if (path.basename(process.argv[1] ?? "") === "check-migrations.mjs") await main();
