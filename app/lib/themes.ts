/**
 * The two looks, in the order they are listed in /account. Each one's colors are
 * in components/common/themes.module.css, under its id. The ids are older than
 * the names, and stay: they're what accounts have saved. The database takes any
 * id (015_two_themes.sql); lib/users.ts shows the default for one that isn't
 * here, so a theme comes or goes without a migration. `background` is the
 * theme's --bg, for the browser's own UI on mobile (ThemeColor) and the
 * installed app's splash screen.
 */
export const themes = [
  { id: "minimal-neutrals", name: "Light", background: "#e6e6e6" },
  { id: "graphite", name: "Dark", background: "#1f2023" },
] as const;

/**
 * What a user can pick, in /account: one of the two, or Automatic, which is Light
 * or Dark as the device is set, and changes with it. The stylesheet does that
 * (prefers-color-scheme), so the page is right before any script runs. Releases
 * from before Automatic show Light for it.
 */
export const themeChoices = [{ id: "automatic", name: "Automatic" }, ...themes] as const;

export type Theme = (typeof themeChoices)[number]["id"];

/**
 * Out of the box: logged out (home, the login pages), and a new account's
 * until they pick another in Account (the users column's default too).
 */
export const defaultTheme: Theme = "automatic";

/** An app with colors of its own on the two themes (themes.module.css, data-look): its --bg in each. */
export const looks = {
  fitness: { "minimal-neutrals": "#f2f2f7", graphite: "#000000" },
} as const;

export type Look = keyof typeof looks;

const ids: ReadonlySet<string> = new Set(themeChoices.map((theme) => theme.id));

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && ids.has(value);
}

/** Automatic's is Light's, for what can't follow the device: the manifest and the link previews. */
export function themeBackground(theme: Theme, look?: Look): string {
  const { id, background } = themes.find((info) => info.id === theme) ?? themes[0];
  return look ? looks[look][id] : background;
}
