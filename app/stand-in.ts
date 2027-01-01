import { createHash, timingSafeEqual } from "node:crypto";
import { escape, hidden, page } from "./page.ts";
import { form, keptBriefly, type Person, type Provider } from "./sign-in.ts";

/** For a preview: made-up people to sign in as, behind one password, since a preview has an address anyone can open. */
export function standIn({ at, password, people }: { at: string; password: string; people: Person[] }): Provider {
  const codes = keptBriefly<Person>();
  const digest = (text: string) => createHash("sha256").update(text).digest();
  const ask = (state: string, wrong = false) => page(`<h1>Who are you, on this preview?</h1>
<p>These people are made up, and so is everything here.</p>${wrong ? "<p><strong>That isn't the password.</strong></p>" : ""}
<form method="post" action="/stand-in">${hidden({ state })}
<p><label>Sign in as <select name="id">${people.map((p) => `<option value="${escape(p.id)}">${escape(p.name)}</option>`).join("")}</select></label></p>
<p><label>The preview's password <input type="password" name="password" required></label></p>
<button>Sign in</button></form>`, wrong ? 403 : 200);
  return {
    title: "Continue",
    start: (state) => `${at}/stand-in?${new URLSearchParams({ state }).toString()}`,
    finish: (code) => Promise.resolve(codes.take(code)),
    route: async (request) => {
      const url = new URL(request.url);
      if (url.pathname !== "/stand-in") return undefined;
      if (request.method !== "POST") return ask(url.searchParams.get("state") ?? "");
      const sent = await form(request);
      const person = people.find((p) => p.id === sent.id);
      if (!person || !timingSafeEqual(digest(sent.password ?? ""), digest(password))) return ask(sent.state ?? "", true);
      return new Response(null, { status: 303, headers: { location: `${at}/oauth/callback?${new URLSearchParams({ code: codes.put(person), state: sent.state ?? "" }).toString()}` } });
    },
  };
}
