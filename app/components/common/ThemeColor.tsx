import { themes, themeBackground, type Look, type Theme } from "@/lib/themes";

/**
 * The browser's own UI on a phone (its bars, the status bar) in the page's
 * color. Automatic has one for each of the device's settings, and the browser
 * takes the one that applies. React moves them into <head>.
 */
export function ThemeColor({ theme, look }: { theme: Theme; look?: Look }) {
  if (theme !== "automatic") return <meta name="theme-color" content={themeBackground(theme, look)} />;
  const [light, dark] = themes;
  return (
    <>
      <meta name="theme-color" media="(prefers-color-scheme: light)" content={themeBackground(light.id, look)} />
      <meta name="theme-color" media="(prefers-color-scheme: dark)" content={themeBackground(dark.id, look)} />
    </>
  );
}
