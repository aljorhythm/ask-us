// Which of its views the page shows, by its address. Back, forward and a link someone sends all work.
import { useSyncExternalStore, type MouseEvent } from "react";
import { z } from "zod";
import { at } from "./at.ts";

export type Place = { view: "waiting" } | { view: "all" } | { view: "thread"; id: string } | { view: "nothing" };

export const addressOf = (place: Exclude<Place, { view: "nothing" }>) => (place.view === "thread" ? `${at()}/threads/${place.id}` : place.view === "all" ? `${at()}?show=all` : at());

function placeOf(address: string): Place {
  const { pathname, searchParams } = new URL(address, "http://page");
  const under = pathname.startsWith(at()) ? pathname.slice(at().length) : undefined;
  const [, id] = /^\/threads\/([^/]+)$/.exec(under ?? "") ?? [];
  if (id !== undefined) return z.uuid().safeParse(id).success ? { view: "thread", id } : { view: "nothing" };
  const show = z.enum(["all"]).optional().safeParse(searchParams.get("show") ?? undefined);
  return (under === "" || under === "/") && show.success ? { view: show.data ?? "waiting" } : { view: "nothing" };
}

const moved = "ask-us:moved";
function listen(changed: () => void) {
  for (const event of ["popstate", moved]) window.addEventListener(event, changed);
  return () => { for (const event of ["popstate", moved]) window.removeEventListener(event, changed); };
}

export const usePlace = (): Place => placeOf(useSyncExternalStore(listen, () => window.location.pathname + window.location.search));

/** For a link within the page. A click that asks for a new tab is the browser's. */
export function go(event: MouseEvent<HTMLAnchorElement>): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  window.history.pushState(null, "", event.currentTarget.href);
  window.dispatchEvent(new Event(moved));
  window.scrollTo(0, 0);
}
