// @vitest-environment jsdom
// The page at /app, given what ask-us answers. What it may be sent, and by whom, is tested in ../inbox.test.ts.
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";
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
/** What the page sent, and what it's told. Nothing is a connection that dropped. */
const Sent = z.object({ id: z.uuid(), after: z.string(), text: z.string().optional(), approve: z.string().optional(), view: z.array(z.object({ type: z.string() })).optional() });
let sent: (z.infer<typeof Sent> & { path: string })[];
let onSent: (body: z.infer<typeof Sent>) => { status: number; body: object } | undefined;
const adds = (...more: object[]) => { answers[`/app/api/threads/${ids.chart}`] = { body: { thread: { ...chart, needsApproval: [], waitingOn: [], log: [asked, note, held, ...more] } } }; };
const refused = (status: number, message: string) => ({ status, body: { error: { code: "x", message } } });

beforeEach(() => {
  answers = {
    "/app/api/me": { body: { name: "sam", app: "ask-us", signOut: "/sign-out" } },
    "/app/api/threads?waitingOn=me": { body: { threads: listed, more: false } },
    "/app/api/threads?sortBy=latestLastLog": { body: { threads: [...listed, { ...exported, last: exported.first }], more: false } },
    [`/app/api/threads/${ids.chart}`]: { body: { thread: { ...chart, log: [asked, note, held] } } },
  };
  sent = [];
  onSent = () => ({ status: 201, body: { entry: { id: "x" } } });
  vi.stubGlobal("fetch", (path: string, init?: { method: string; body: string }) => {
    if (init) {
      const body = Sent.parse(JSON.parse(init.body));
      sent.push({ path, ...body });
      const answer = onSent(body);
      return answer ? Promise.resolve(Response.json(answer.body, { status: answer.status })) : Promise.reject(new TypeError("the connection dropped"));
    }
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
  expect(screen.queryByText(/Needs an answer|Waiting for support|Waiting for human/)).toBeNull(); // it's said already
  expect(screen.queryByText("Can I export?")).toBeNull();
  await waitFor(() => { expect(document.title).toBe("(1) Waiting for you · ask-us"); });

  await user.click(screen.getByText("All"));
  await screen.findByText("Can I export?");
  expect(screen.getByText("Waiting for kim")).toBeDefined();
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
  expect(within(second).getByText("Only support sees this")).toBeDefined();
  expect(within(third).getByText("Not sent yet. A human has to approve it, because it names a day")).toBeDefined();
  expect(screen.getAllByText("2 hours ago")).toHaveLength(3);
});

test("someone the app gave no name is the end of their id, which tells two of them apart, with the whole of it once in their thread", async () => {
  const id = "dea0f953-2ecd-46e6-bbaa-b7d25b7fc51c";
  const nameless = { type: "reporter", identity: { provider: "app", id } };
  const wrote = entry(nameless, "Hello?");
  answers["/app/api/threads?waitingOn=me"] = { body: { threads: [{ ...chart, reporter: nameless, messages: 1, needsApproval: [], first: wrote, last: wrote }], more: false } };
  answers[`/app/api/threads/${ids.chart}`] = { body: { thread: { ...chart, reporter: nameless, needsApproval: [], log: [wrote] } } };
  const user = userEvent.setup();
  open("/app");
  await user.click(await screen.findByText("User …7fc51c"));
  await screen.findByRole("heading", { name: "From User …7fc51c" });
  expect(screen.getByText(`Their id: ${id}`)).toBeDefined();
  expect(screen.getByRole("button", { name: "Send to User …7fc51c" })).toBeDefined();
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

test("an app that answers in its own way, with its sign-in page or a bare 401, means the same", async () => {
  for (const answer of [() => new Response("<h1>Sign in</h1>", { headers: { "content-type": "text/html" } }), () => new Response("Unauthorized", { status: 401 })]) {
    vi.stubGlobal("fetch", () => Promise.resolve(answer()));
    open("/app");
    expect((await screen.findByText("Sign in again")).getAttribute("href")).toBe("/app");
    cleanup();
  }
});

test("at an address the app chose, its links and what it asks for are all under that one", async () => {
  const user = userEvent.setup();
  answers = Object.fromEntries(Object.entries(answers).map(([path, answer]) => [path.replace("/app/", "/makers/inbox/"), answer]));
  answers["/makers/inbox/api/me"] = { body: { name: "Sam", app: "Charts" } };
  const root = document.createElement("div");
  root.id = "root";
  root.dataset.at = "/makers/inbox";
  document.body.append(root);
  try {
    open("/makers/inbox");
    await user.click(await screen.findByText(/My chart is empty/));
    expect(await screen.findAllByRole("listitem")).toHaveLength(3);
    expect(window.location.pathname).toBe(`/makers/inbox/threads/${ids.chart}`);
    expect(screen.getByText("Charts support").getAttribute("href")).toBe("/makers/inbox");
    expect(document.title).toContain("· Charts");
    expect(screen.queryByText("Sign out")).toBeNull();
    cleanup();
    open("/app");
    expect((await screen.findByRole("alert")).textContent).toContain("There is nothing at this address.");
  } finally {
    root.remove();
  }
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

// ── answering and approving ──────────────────────────────────────────────────────────────────────────────────────────

const sam = { type: "human support", name: "sam", identity: { provider: "app", id: "s" } };
const everyone = [{ type: "reporter" }, { type: "agent support" }, { type: "human support" }];
const box = () => screen.findByLabelText<HTMLTextAreaElement>(/Answer mina/);
const press = (name: string) => screen.getByRole("button", { name });

test("they write an answer, and it goes to the person, after the last thing they read", async () => {
  const user = userEvent.setup();
  open(`/app/threads/${ids.chart}`);
  expect((await box()).value).toBe("");
  expect(press("Send to mina").hasAttribute("disabled")).toBe(true);
  await user.type(await box(), "It's fixed.");
  onSent = ({ id, text }) => { adds(entry(sam, text ?? "", { id })); return { status: 201, body: { entry: { id } } }; };
  await user.click(press("Send to mina"));
  expect((await screen.findByText("It's fixed.", { selector: ".log *" })).className).toBe("text");
  expect(sent).toMatchObject([{ path: `/app/api/threads/${ids.chart}/log`, after: held.id, text: "It's fixed.", view: everyone }]);
  await waitFor(async () => { expect((await box()).value).toBe(""); });

  await user.type(await box(), "Anything else?");
  await user.click(press("Send to mina"));
  await waitFor(() => { expect(sent).toHaveLength(2); });
  expect(sent[1]?.id).not.toBe(sent[0]?.id); // another message, so another id
});

test("they let an answer go out as it is", async () => {
  const user = userEvent.setup();
  open(`/app/threads/${ids.chart}`);
  await user.click(await screen.findByRole("button", { name: "Approve and send to mina" }));
  expect(sent).toMatchObject([{ path: `/app/api/threads/${ids.chart}/log`, after: held.id, approve: held.id }]);
});

test("when the connection drops what they wrote stays, and sending it again is the same message", async () => {
  const user = userEvent.setup();
  open(`/app/threads/${ids.chart}`);
  await user.type(await box(), "It's fixed.");
  onSent = () => undefined;
  await user.click(press("Send to mina"));
  expect((await screen.findByRole("alert")).textContent).toContain("Press it again: it's never sent twice.");
  expect((await box()).value).toBe("It's fixed.");
  onSent = () => ({ status: 201, body: { entry: { id: "x" } } });
  await user.click(press("Send to mina"));
  await waitFor(async () => { expect((await box()).value).toBe(""); });
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
});

test("when the connection drops after it arrived, the thread shows it, and nothing is left to send", async () => {
  const user = userEvent.setup();
  open(`/app/threads/${ids.chart}`);
  await user.type(await box(), "It's fixed.");
  onSent = ({ id }) => { adds(entry(sam, "It's fixed.", { id })); return undefined; };
  await user.click(press("Send to mina"));
  await screen.findByText("It's fixed.", { selector: ".log *" });
  await waitFor(async () => { expect((await box()).value).toBe(""); });
  expect(screen.queryByRole("alert")).toBeNull();
});

test("changed after a try that did arrive, it isn't sent as another one before they see that", async () => {
  const user = userEvent.setup();
  open(`/app/threads/${ids.chart}`);
  await user.type(await box(), "It's fixed.");
  onSent = () => undefined;
  await user.click(press("Send to mina"));
  await screen.findByRole("alert");
  await user.type(await box(), " Sorry!");
  onSent = ({ id }) => { adds(entry(sam, "It's fixed.", { id })); return { status: 409, body: { error: { code: "id_reused", message: "This id was used for something else. Make a new one." } } }; };
  await user.click(press("Send to mina"));
  await waitFor(() => { expect(screen.getByRole("alert").textContent).toContain("What you sent before did arrive"); });
  expect(sent[1]?.id).toBe(sent[0]?.id);
  expect((await box()).value).toBe("It's fixed. Sorry!");
  await user.click(press("Send to mina"));
  await waitFor(() => { expect(sent).toHaveLength(3); });
  expect(sent[2]?.id).not.toBe(sent[0]?.id);
});

test("someone wrote while they did: they're shown that, and nothing they wrote is lost", async () => {
  const user = userEvent.setup();
  open(`/app/threads/${ids.chart}`);
  await user.type(await box(), "It's fixed.");
  const late = entry(mina, "Never mind, it works now.");
  onSent = () => { adds(late); return { status: 409, body: { error: { code: "newer_entry", message: "Something was added since that entry." } } }; };
  await user.click(press("Send to mina"));
  await screen.findByText("Never mind, it works now.");
  expect(screen.getByRole("alert").textContent).toContain("Not sent. Something was added meanwhile");
  expect((await box()).value).toBe("It's fixed.");
  await user.click(press("Send to mina"));
  await waitFor(() => { expect(sent).toHaveLength(2); });
  expect(sent[1]?.after).toBe(late.id);
});

test("what comes in while they write is pointed out before they send", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
  open(`/app/threads/${ids.chart}`);
  await user.type(await box(), "It's fixed.");
  expect(screen.queryByText(/came in while you were writing/)).toBeNull();
  adds(entry(mina, "Never mind, it works now."));
  await vi.advanceTimersByTimeAsync(16_000);
  await screen.findByText(/came in while you were writing/);
  expect((await box()).value).toBe("It's fixed.");
});

test("signed out meanwhile, they sign in beside it and what they wrote stays", async () => {
  const user = userEvent.setup();
  open(`/app/threads/${ids.chart}`);
  await user.type(await box(), "It's fixed.");
  onSent = () => refused(401, "Sign in first.");
  await user.click(press("Send to mina"));
  const link = await screen.findByText("Sign in again");
  expect([link.getAttribute("href"), link.getAttribute("target")]).toEqual([`/app/threads/${ids.chart}`, "_blank"]);
  expect((await box()).value).toBe("It's fixed.");
});

test("too long to send is said before it's sent", async () => {
  const user = userEvent.setup();
  open(`/app/threads/${ids.chart}`);
  await user.click(await box());
  await user.paste("a".repeat(4_003));
  expect(screen.getByText("3 characters too long")).toBeDefined();
  expect(press("Send to mina").hasAttribute("disabled")).toBe(true);
});

test("who approved is one line, not a message", async () => {
  adds(entry(sam, "", { text: undefined, approves: { id: held.id } }));
  open(`/app/threads/${ids.chart}`);
  const last = (await screen.findAllByRole("listitem")).at(-1);
  expect(last?.className).toBe("event");
  expect(last?.textContent).toContain("sam approved the answer");
});

test("who should act next is said in words, and what the words mean is a click away", async () => {
  adds();
  open(`/app/threads/${ids.chart}`);
  await screen.findByText("Nothing left to do");
  expect(screen.getByText("What these words mean").getAttribute("href")).toMatch(/docs\/words\.md$/);
  cleanup();
  answers[`/app/api/threads/${ids.chart}`] = { body: { thread: { ...chart, needsApproval: [], waitingOn: ["support", "reporter"], log: [asked] } } };
  open(`/app/threads/${ids.chart}`);
  await screen.findByText("Needs an answer");
  expect(screen.getByText("Waiting for mina")).toBeDefined();
  expect(screen.queryByText("Needs your approval")).toBeNull();
});
