import type { Metadata } from "next";
import { requireUser } from "@/auth";
import { AuthPage } from "@/components/auth/AuthPage";
import { FriendRequestButton } from "@/components/social/FriendRequestButton";
import { appViewport } from "@/lib/apps";
import { personAt } from "@/lib/friends";
import { HttpError } from "@/lib/http";
import { friendLink } from "@/lib/social-types";

export const metadata: Metadata = { title: "add a friend", robots: { index: false, follow: false } };
export const viewport = appViewport;

const profile = { href: "/shows/profile", label: "Open your profile" };

// Someone's own link, which they gave (Profile, Copy my link): asking them to be
// friends. Opening it never asks by itself. Whoever isn't there and whoever blocked
// you get the same answer (lib/friends.ts).
export default async function FriendLinkPage({ params }: PageProps<"/friends/[username]">) {
  const { username } = await params;
  const { id } = await requireUser(friendLink(username));
  let person;
  try {
    person = await personAt(id, username);
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    return <AuthPage title="Try again later" intro={error.message} action={profile} />;
  }
  if (!person)
    return (
      <AuthPage
        title="No one found"
        intro="No account has this link. Check it with whoever sent it to you."
        action={profile}
      />
    );
  if (person.id === id)
    return (
      <AuthPage
        title="This link is yours to send"
        intro="Whoever opens it can ask to be your friend."
        action={profile}
      />
    );
  const name = person.name ? `${person.name} (@${person.username})` : `@${person.username}`;
  if (person.relation === "friend")
    return (
      <AuthPage
        title={name}
        intro="You're already friends."
        action={{ href: `/shows/profile/${person.id}`, label: "Open their profile" }}
      />
    );
  if (person.relation === "outgoing")
    return (
      <AuthPage title={name} intro="You've sent them a friend request. Now they have to accept it." action={profile} />
    );
  return (
    <AuthPage
      title={name}
      intro={
        person.relation === "incoming"
          ? "They sent you a friend request."
          : "Friends see each other's movies, TV shows and books, and what they did lately."
      }
      form={<FriendRequestButton username={person.username} incoming={person.relation === "incoming"} />}
    />
  );
}
