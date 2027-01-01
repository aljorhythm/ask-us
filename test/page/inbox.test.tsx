// @vitest-environment jsdom
// The page at /app, given what ask-us answers. What it may be sent, and by whom, is tested in ../inbox.test.ts.
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Inbox } from "../../web/inbox.tsx";

const ids = { chart: "11111111-1111-4111-8111-111111111111", export: "22222222-2222-4222-8222-222222222222" };
let n = 0;
const entry = (actor: object, text: string, more: object = {}) => ({ id: `33333333-3333-4333-8333-${String(++n).padStart(12, "0")}`, at: new Date(Date.now() - 2 * 3600_000).toISOString(), actor, view: [{ type: "reporter" }], text, waitingOn: [], ...more });
const mina = { type: "reporter", name: "mina", identity: { provider: "app", id: "u2" } };
const helper = { type: "agent support", name: "helper", identity: { provider: "ask-us", id: "h" } };

const asked = entry(mina, "My chart is empty <img src=x onerror=alert(1)>");
const note = entry(helper, "A skipped day draws nothing.", { view: [{ type: "agent support" }, { type: "human support" }] });
const held = entry(helper, "Fixed by Friday.", { approval: { neededFrom: "human", why: "it names a day" } });
const chart = { id: ids.chart, reporter: mina, waitingOn: ["human"], needsApproval: [held] };
const exported = { id: ids.export, reporter: mina, waitingOn: ["kim"], needsApproval: [], messages: 1, first: entry(mina, "Can I export?") };
const listed = [{ ...chart, messages: 3, first: asked, last: held }];

/** What each address answers, and who asked. A test changes it as the app would. */
let answers: Record<string, { status?: number; body: object }>;
const refused = (status: number, message: string) => ({ status, body: { error: { code: "x", message } } });

beforeEach(() => {
  answers = {
    "/app/api/me": { body: { name: "sam", signOut: true } },
    "/app/api/threads?waitingOn=me": { body: { threads: listed, more: false } },
    "/app/api/threads?sortBy=latestLastLog": { body: { threads: [...listed, { ...exported, last: exported.first }], more: false } },
    [`/app/api/threads/${ids.chart}`]: { body: { thread: { ...chart, log: [asked, note, held] } } },
  };
  vi.stubGlobal("fetch", (path: string) => {
    const { status = 200, body } = answers[path] ?? refused(404, "There is no such thread.");
    return Promise.resolve(Response.json(body, { status }));
  });
  vi.stubGlobal("scrollTo", () => undefined);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const open = (address: string) => {
  window.history.replaceState(null, "", address);
  return render(<Inbox />);
};

test("what waits for them, then every thread, then the whole of one, and back", async () => {
  const user = userEvent.setup();
  open("/app");
  await screen.findByText(/My chart is empty/);
  expect(screen.getByText("sam")).toBeDefined();
  expect(screen.getByText("Needs your approval")).toBeDefined();
  expect(screen.queryByText(/Waits on/)).toBeNull(); // it's said already
  expect(screen.queryByText("Can I export?")).toBeNull();
  await waitFor(() => { expect(document.title).toBe("(1) Waiting for you · ask-us"); });

  await user.click(screen.getByText("All"));
  await screen.findByText("Can I export?");
  expect(screen.getByText("Waits on kim")).toBeDefined();
  expect(window.location.search).toBe("?show=all");

  await user.click(screen.getByText(/My chart is empty/));
  const log = await screen.findAllByRole("listitem");
  expect(log.map((li) => within(li).getByRole("strong").textContent)).toEqual(["mina", "helper", "helper"]);
  expect(window.location.pathname).toBe(`/app/threads/${ids.chart}`);

  window.history.back();
  await screen.findByText("Can I export?");
});

test("in a thread: what only support sees, and what wasn't sent, and why", async () => {
  open(`/app/threads/${ids.chart}`);
  const [, second, third] = await screen.findAllByRole("listitem");
  if (!second || !third) throw new Error("the log is short");
  expect(within(second).getByText("Support only")).toBeDefined();
  expect(within(third).getByText("Not sent. It waits for approval: it names a day")).toBeDefined();
  expect(screen.getAllByText("2 hours ago")).toHaveLength(3);
});

test("what people wrote is shown as they wrote it, and makes nothing on the page", async () => {
  for (const address of ["/app", `/app/threads/${ids.chart}`]) {
    const { container, unmount } = open(address);
    await screen.findByText("My chart is empty <img src=x onerror=alert(1)>");
    expect(container.querySelector("img[src=x]")).toBeNull();
    unmount();
  }
});

test("something new shows up by itself", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  answers["/app/api/threads?waitingOn=me"] = { body: { threads: [], more: false } };
  open("/app");
  await screen.findByText("Nothing waits for you.");
  answers["/app/api/threads?waitingOn=me"] = { body: { threads: listed, more: false } };
  await vi.advanceTimersByTimeAsync(16_000);
  await screen.findByText(/My chart is empty/);
});

test("when it can't be read it says why, and keeps what it had", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  open("/app");
  await screen.findByText(/My chart is empty/);
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("offline")));
  await vi.advanceTimersByTimeAsync(16_000);
  expect((await screen.findByRole("alert")).textContent).toContain("can't be reached");
  expect(screen.getByText(/My chart is empty/)).toBeDefined();
});

test("whoever is signed out meanwhile is told to sign in again, back to where they were", async () => {
  answers[`/app/api/threads/${ids.chart}`] = refused(401, "Sign in first.");
  open(`/app/threads/${ids.chart}`);
  expect((await screen.findByText("Sign in again")).getAttribute("href")).toBe(`/app/threads/${ids.chart}`);
});

test("a thread that isn't there, and an address that isn't one", async () => {
  open(`/app/threads/${ids.export}`);
  expect((await screen.findByRole("alert")).textContent).toContain("There is no such thread.");
  cleanup();
  for (const address of ["/app/threads/nonsense", "/app/other", "/app?show=nonsense"]) {
    open(address);
    expect((await screen.findByRole("alert")).textContent).toContain("There is nothing at this address.");
    cleanup();
  }
});
