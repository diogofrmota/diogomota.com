import { themes, themeBackground, type Theme } from "@/lib/themes";

/**
 * The browser's own UI on a phone (its bars, the status bar) in the page's
 * color. Automatic has one for each of the device's settings, and the browser
 * takes the one that applies. React moves them into <head>.
 */
export function ThemeColor({ theme }: { theme: Theme }) {
  if (theme !== "automatic") return <meta name="theme-color" content={themeBackground(theme)} />;
  const [light, dark] = themes;
  return (
    <>
      <meta name="theme-color" media="(prefers-color-scheme: light)" content={light.background} />
      <meta name="theme-color" media="(prefers-color-scheme: dark)" content={dark.background} />
    </>
  );
}
