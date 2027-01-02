import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, test } from "vitest";
import { defaultTheme, isTheme, looks, themeBackground, themes } from "@/lib/themes";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = read("components/common/themes.module.css").replace(/\/\*[\s\S]*?\*\//g, "");

/** The colors of the rule whose selectors have this data-theme, inside the media query or not. */
function colors(theme: string, dark = false): Record<string, string> {
  const media = css.indexOf("@media");
  const part = dark ? css.slice(media) : css.slice(0, media);
  const rule = part.slice(part.indexOf(`[data-theme="${theme}"]`));
  const body = rule.slice(rule.indexOf("{") + 1, rule.indexOf("}"));
  return Object.fromEntries([...body.matchAll(/([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value]));
}

/** Fitness's own colors on a theme (data-look): the first of light-dark() on Light, the second on Dark. */
function fitnessColors(theme: string): Record<string, string> {
  const rule = css.slice(css.indexOf('[data-look="fitness"]'));
  const body = rule.slice(rule.indexOf("{") + 1, rule.indexOf("}"));
  return Object.fromEntries(
    [...body.matchAll(/([\w-]+):\s*light-dark\((#\w{6}),\s*(#\w{6})\);/g)].map(([, name, light, dark]) => [
      name,
      theme === "graphite" ? dark : light,
    ]),
  );
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG's contrast ratio. */
function contrast(a: string, b: string): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

/** A color's hue in OKLCH, in degrees: how far apart two are is how unlike they look, whatever their lightness. */
function hue(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const yellow = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return (Math.atan2(yellow, a) * 180) / Math.PI;
}

describe("the themes", () => {
  test("Automatic, the default, has Light's colors, and Dark's on a device set to dark", () => {
    expect(defaultTheme).toBe("automatic");
    expect(isTheme("automatic")).toBe(true);
    expect(isTheme("space")).toBe(false);
    expect(colors("automatic")).toEqual(colors("minimal-neutrals"));
    expect(colors("automatic", true)).toEqual(colors("graphite"));
    expect(themeBackground("automatic")).toBe(themeBackground("minimal-neutrals"));
  });

  test.each(themes)("$name: text at 4.5:1, and fields and switches that are off at 3:1", ({ id, background }) => {
    const theme = colors(id);
    expect(theme["--bg"]).toBe(background);
    const backgrounds = ["--bg", "--surface", "--hover", "--accent-soft"];
    for (const name of backgrounds) {
      expect(contrast(theme["--control-border"], theme[name]), `control border on ${name}`).toBeGreaterThanOrEqual(3);
    }
    expect(contrast(theme["--control-border"], "#ffffff"), "a switch's knob").toBeGreaterThanOrEqual(3);
    for (const text of ["--text", "--muted"]) {
      for (const name of backgrounds.slice(0, 3)) {
        expect(contrast(theme[text], theme[name]), `${text} on ${name}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe("Fitness's colors, one for each thing kept", () => {
  const fitness = read("components/fitness/Fitness.module.css").replace(/\/\*[\s\S]*?\*\//g, "");

  test.each(themes)("on $name, its own look passes as the theme does", ({ id }) => {
    const look = fitnessColors(id);
    expect(Object.keys(look).sort()).toEqual(
      Object.keys(colors(id))
        .filter((name) => name.startsWith("--"))
        .sort(),
    );
    expect(look["--bg"]).toBe(looks.fitness[id]);
    expect(themeBackground(id, "fitness")).toBe(look["--bg"]);
    const backgrounds = ["--bg", "--surface", "--hover"];
    for (const name of [...backgrounds, "--accent-soft"])
      expect(contrast(look["--control-border"], look[name]), `control border on ${name}`).toBeGreaterThanOrEqual(3);
    expect(contrast(look["--control-border"], "#ffffff"), "a switch's knob").toBeGreaterThanOrEqual(3);
    for (const text of ["--text", "--muted", "--accent", "--danger", "--success"])
      for (const name of backgrounds)
        expect(contrast(look[text], look[name]), `${text} on ${name}`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(look["--accent"], look["--accent-soft"])).toBeGreaterThanOrEqual(4.5);
  });

  const metrics = ["kcal", "steps", "water", "supplements", "weight", "lifting", "running"];

  /** A thing's color in Light and in Dark. */
  function metricColors(metric: string): [string, string] {
    const found = [...fitness.matchAll(new RegExp(`--${metric}:\\s*light-dark\\((#\\w{6}),\\s*(#\\w{6})\\);`, "g"))];
    expect(found).toHaveLength(1);
    return [found[0][1], found[0][2]];
  }

  test.each(themes)("on $name, each is told apart by its hue, from what is done and what is wrong too", ({ id }) => {
    const look = fitnessColors(id);
    const colorOf = (metric: string) => metricColors(metric)[id === "graphite" ? 1 : 0];
    expect(colorOf("lifting"), "lifting is the accent").toBe(look["--accent"]);
    const hues = [
      ...metrics.map((metric) => [metric, hue(colorOf(metric))] as const),
      ["done", hue(look["--success"])] as const,
      ["wrong", hue(look["--danger"])] as const,
    ];
    for (const [i, [name, one]] of hues.entries())
      for (const [other, two] of hues.slice(i + 1)) {
        const apart = Math.abs(one - two) % 360;
        expect(Math.min(apart, 360 - apart), `${name} and ${other}`).toBeGreaterThanOrEqual(25);
      }
  });

  test("the rings' brighter colors: 3:1 on the page and on a card", () => {
    const day = read("components/fitness/Day.module.css");
    const found = [...day.matchAll(/--(?:from|to):\s*light-dark\((#\w{6}),\s*(#\w{6})\);/g)];
    expect(found).toHaveLength(8);
    for (const [, light, dark] of found)
      for (const name of ["--bg", "--surface"]) {
        expect(contrast(light, fitnessColors("minimal-neutrals")[name]), `${light} on ${name}`).toBeGreaterThanOrEqual(
          3,
        );
        expect(contrast(dark, fitnessColors("graphite")[name]), `${dark} on ${name}`).toBeGreaterThanOrEqual(3);
      }
  });

  test("the vivid ones, for rings, bars and big numbers: 3:1 on the page and on a card", () => {
    const found = [...fitness.matchAll(/--([\w-]+-vivid|flame):\s*light-dark\((#\w{6}),\s*(#\w{6})\);/g)].map(
      ([, name, light, dark]) => ({ name, light, dark }),
    );
    expect(found.map(({ name }) => name).sort()).toEqual(
      [...metrics.map((metric) => `${metric}-vivid`), "flame"].sort(),
    );
    for (const { name, light, dark } of found)
      for (const place of ["--bg", "--surface"]) {
        const on = (id: string) => fitnessColors(id)[place];
        expect(contrast(light, on("minimal-neutrals")), `${name} on ${place}, Light`).toBeGreaterThanOrEqual(3);
        expect(contrast(dark, on("graphite")), `${name} on ${place}, Dark`).toBeGreaterThanOrEqual(3);
      }
  });

  test("white on the main buttons' gradient, from end to end", () => {
    const ends = [...fitness.matchAll(/--energy-(?:from|to):\s*(#\w{6});/g)].map(([, color]) => color);
    expect(ends).toHaveLength(2);
    for (const color of ends) expect(contrast(color, "#ffffff"), color).toBeGreaterThanOrEqual(4.5);
  });

  test.each(metrics)("%s: 4.5:1 as text, and under text on it, in Light and Dark", (metric) => {
    const [light, dark] = metricColors(metric);
    for (const [id, color] of [
      ["minimal-neutrals", light],
      ["graphite", dark],
    ])
      for (const name of ["--bg", "--surface", "--hover"])
        expect(contrast(color, fitnessColors(id)[name]), `${metric} on ${name} of ${id}`).toBeGreaterThanOrEqual(4.5);
  });
});

describe("the page shown offline for one that was never kept (public/sw.js)", () => {
  /** The worker's answer to opening `path` with no connection, with this copy of home kept, or none. */
  async function open(path: string, home?: string) {
    const listeners: Record<string, (event: unknown) => void> = {};
    const kept = (key: Request | string) =>
      home && new URL(typeof key === "string" ? key : key.url).pathname === "/" ? new Response(home) : undefined;
    vm.runInNewContext(read("public/sw.js"), {
      self: {
        location: new URL("https://site.test/sw.js"),
        addEventListener: (type: string, listener: (event: unknown) => void) => (listeners[type] = listener),
      },
      caches: { open: async () => ({ match: async (key: Request) => kept(key) }) },
      fetch: async () => {
        throw new TypeError("Failed to fetch");
      },
      URL,
      Request,
      Response,
      performance,
      setTimeout,
      clearTimeout,
    });
    let answer: Promise<Response> | undefined;
    listeners.fetch({
      request: { method: "GET", url: `https://site.test${path}`, mode: "navigate", headers: new Headers() },
      waitUntil: () => {},
      respondWith: (response: Promise<Response>) => (answer = response),
    });
    const response = await answer!;
    return { status: response.status, html: await response.text() };
  }

  test("has the site's colors, Home and Try again, and asks for nothing else", async () => {
    const { status, html } = await open("/books/discover");
    expect(status).toBe(503);
    expect(html).toContain('<a href="/">Home</a><a href="">Try again</a>');
    expect(html).toContain("prefers-color-scheme:dark");
    expect(html).not.toMatch(/<script|<link|<img|url\(/);
    for (const { id } of themes) {
      const theme = colors(id);
      for (const name of ["--bg", "--surface", "--text", "--muted", "--border", "--accent"]) {
        expect(html, `${name} of ${id}`).toContain(`${name}:${theme[name]}`);
      }
    }
  });

  test("is in the theme the account chose, as its kept home says", async () => {
    const { html } = await open("/tasks", '<div class="shell" data-theme="graphite">');
    expect(html).toContain('<meta name="theme-color" content="#1f2023">');
    expect(html).not.toContain("#e6e6e6");
    expect((await open("/tasks", '<div data-theme="automatic">')).html).toContain("prefers-color-scheme:dark");
  });

  test("on home itself, only offers Try again", async () => {
    expect((await open("/")).html).toContain('<nav aria-label="What to do next"><a href="">Try again</a></nav>');
  });
});
