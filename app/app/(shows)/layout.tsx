import { requireUser } from "@/auth";
import { ShowsData } from "@/components/shows/ShowsData";
import { defaultTheme } from "@/lib/themes";
import { findUserById } from "@/lib/users";

// Trackers' Movies (/movies) and TV Shows (/shows): one layout, so their data
// stays loaded going from one tab to the other (components/shows/ShowsData).
// proxy.ts keeps logged-out users out; their pages check the session too.
export default async function ShowsLayout({ children }: LayoutProps<"/">) {
  const { id } = await requireUser("/shows");
  const theme = (await findUserById(id))?.themePreference ?? defaultTheme;
  return (
    <ShowsData userId={id} version={process.env.APP_VERSION ?? "dev"} theme={theme}>
      {children}
    </ShowsData>
  );
}
