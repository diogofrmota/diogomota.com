import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const mail = vi.hoisted(() => ({ sent: 0, from: "192.0.2.1" }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": mail.from }) }));
vi.mock("@/lib/email", () => ({
  sendEmail: async () => void mail.sent++,
  emailHtml: (parts: string[]) => parts.join(""),
  escapeHtml: (text: string) => text,
}));
import { sendContactForm } from "@/lib/contact-message";
import { changeEmailLimit, clientNetwork, loginAccountLimit, networkOf, savedLimit } from "@/lib/rate-limit";

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-23T12:00:00Z") });
  vi.stubEnv("CONTACT_EMAIL", "owner@example.test");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("the network an address is counted as", () => {
  test("an IPv4 address is itself, however it is written", () => {
    expect(networkOf("192.0.2.7")).toBe("192.0.2.7");
    expect(networkOf("::ffff:192.0.2.7")).toBe("192.0.2.7");
  });

  test("an IPv6 address is its first 64 bits, however it is written", () => {
    const home = networkOf("2001:db8:1:2:aaaa:bbbb:cccc:dddd");
    expect(networkOf("2001:db8:1:2::1")).toBe(home);
    expect(networkOf("2001:0DB8:0001:0002:0:0:0:9")).toBe(home);
    expect(networkOf("2001:db8:1:3::1")).not.toBe(home);
    expect(networkOf("2001:db8::1")).toBe(networkOf("2001:db8:0:0:ffff::"));
    expect(networkOf("::1")).toBe("0:0:0:0::/64");
  });

  test("comes from the first address nginx passes on", () => {
    expect(clientNetwork(new Headers({ "x-forwarded-for": "2001:db8:1:2::5, 10.0.0.1" }))).toBe("2001:db8:1:2::/64");
    expect(clientNetwork(new Headers())).toBe("unknown");
  });
});

test("links to a new email: 3 an hour and 6 a day per user, 3 a day per address", () => {
  const hour = 60 * 60_000;
  const ask = (user: string, email = `${Math.random()}@example.test`) => changeEmailLimit(user, email);
  expect([1, 2, 3, 4].map(() => ask("ana"))).toEqual([true, true, true, false]);
  vi.advanceTimersByTime(hour + 1);
  expect([1, 2, 3].map(() => ask("ana"))).toEqual([true, true, true]);
  vi.advanceTimersByTime(hour + 1);
  expect(ask("ana")).toBe(false);
  // One stranger's address, from several accounts.
  expect(["b", "c", "d", "e"].map((user) => ask(user, "Stranger@example.test"))).toEqual([true, true, true, false]);
});

test("wrong passwords for one account: 20, from any network, and started again by a login", () => {
  for (let i = 0; i < 20; i++) expect(loginAccountLimit("ana")).toBe(true);
  expect(loginAccountLimit("ana")).toBe(false);
  expect(loginAccountLimit("rui")).toBe(true);
  loginAccountLimit.forget("ana");
  expect(loginAccountLimit("ana")).toBe(true);
});

test("what one user saves is counted by its size: 100 MB a day", () => {
  const megabyte = 1024 * 1024;
  const day = 24 * 60 * 60;
  expect(savedLimit("ana", 99 * megabyte)).toBe(true);
  // One too large isn't saved, so it isn't counted: a smaller one still fits.
  expect(savedLimit("ana", 2 * megabyte)).toBe(false);
  expect(savedLimit("ana", megabyte)).toBe(true);
  expect(savedLimit("ana", 1)).toBe(false);
  expect(savedLimit.retryAfter("ana")).toBe(day);
  expect(savedLimit("rui", 1)).toBe(true);
  vi.advanceTimersByTime(day * 1000 + 1);
  expect(savedLimit("ana", 1)).toBe(true);
});

test("the forms send at most 20 messages a day, everyone's together, and keep the one refused", async () => {
  const send = (network: number) => {
    mail.from = `198.51.100.${network}`;
    const form = new FormData();
    form.set("name", "Ana");
    form.set("email", "ana@example.test");
    form.set("message", "Hello");
    return sendContactForm(form, { subject: (name) => name, sent: "Thanks", empty: "Write something", from: "a test" });
  };
  // Five from each of four networks.
  for (let i = 0; i < 20; i++) expect(await send(Math.floor(i / 5))).toEqual({ success: "Thanks" });
  expect(await send(9)).toEqual({
    error: "The site has had too many messages today. Copy yours and try again tomorrow.",
    values: { name: "Ana", email: "ana@example.test", message: "Hello" },
  });
  expect(mail.sent).toBe(20);
  vi.advanceTimersByTime(24 * 60 * 60_000 + 1);
  expect(await send(9)).toEqual({ success: "Thanks" });
});
