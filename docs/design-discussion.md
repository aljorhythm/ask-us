# The design so far: a record of the discussion that started this repository

A record of a discussion with the user on 2026-12-27. It started from yat6-me's proposed
[ADR 0014](https://github.com/aljorhythm/yat6-me/pull/358) (feedback from users) and its comments, and widened to
every app. Nothing is built. Each part says whether it is **decided**, **proposed** or **open**, and quotes what
the user said that moved it.

## Where it started, and how it changed

1. **yat6-me's ADR 0014** proposed feedback by email first, then `POST /api/feedback` with a Claude tool, then a
   form. Comments there argued for the tool first, delivery before storage, quoting back what was kept, and no
   tool that reads other people's feedback.
2. **"I am also thinking across the apps I do."** So: shared rules and one place the owner reads, each app
   keeping its own way in.
3. **"The thing is with an agent flow now."** Feedback is the start of the loop the apps already run: a request
   becomes a work item, a session builds it, the person hears it's done.
4. **"We need to think in the perspective of the user, rather than a corporate department doing support."** The
   biggest change: see the next section.
5. **"Is there an open source feedback library?"** Looked at, not chosen: see Not this.
6. **"We can plug in that creates database etc... allows scoped tickets - raised from, identity - who can access
   (allowed users), content."** A module of our own, in a new repository, with the design kept in the playbook:
   "this is not really a devtool, more in our playbook".
7. **"Microservice architecture - usually admin capabilities is loosely decoupled"**, and **"internal admin tools
   have their own identity"**. The owner's side moves out of the apps.
8. **"The mongodb vs postgres needs to be thought about - do we stick with one, which I think we should. If we
   communicate RPC then it doesn't really matter."** So a service with its own database, not a library with tables
   in each app.
9. **"We can run agents to listen for these asks and attend to them"**, then **"MVP is really easy right, I run an
   agent that has product and source code context, then just repeatedly comb asks, do something about it - reply /
   add internal notes / close / add ticket"**, and **"because it's a bot, maybe sometimes reply needs to be manual
   gated"**.

## From the person's seat (decided)

A person using a small tool doesn't file anything. In order, they want:

1. **An answer now.** "This number looks wrong" is usually a question first: the app's agent tools explain how it
   was made.
2. **To have it done now,** when a tool can do it.
3. **If it can't be done, one yes:** "it can't do that yet, shall I pass it on?", sending the request that failed.
   No form, no category.
4. **To notice when it got better,** in one sentence, where they said it.
5. **To feel a person heard them:** a line back in the maker's words is worth more than a status.

So the service is plumbing. Its words (ticket, status, triage) never reach the person, who sees their own asks and
the replies. It never asks them: no ratings, no prompt after an error.

## The word, and the repository's name (decided)

- **The person's word is "ask"** ("ask is good", "ask then"). Nobody submits feedback to an agent: they ask it
  things, and a question, a complaint and a wish all arrive that way. Not "asks" as a noun, which the user found
  "a little corporate-ish". Not Singlish ("not to the level of singlish"): the plain word an everyday person uses
  with an agent or an app.
- **"Help is also ok":** in a page, the way in can be labelled Help, where a stuck person looks.
- **The repository is `ask-us`,** private ("set private"). It was made as `ask`; the user then said "let's choose
  a name", and from `ask`, `earshot`, `passiton`, `justask` and `btw` proposed and chose "ask-us": it keeps the
  word, reads as a small shop's "ask us", and can be found where `ask` alone can't.

## What an ask holds (the user's three parts)

- **Raised from:** the app, the way in (page, Claude, API), what it's about (a metric, a link, a game), and the
  app's version.
- **Identity, and who can access:** who raised it, and an explicit list of who may read it: app users only,
  starting with the raiser alone. An operator is never on that list.
- **Content:** their words as they said them, and a thread of messages. A message is a reply the person sees, or
  an internal note they don't.
- **State:** open, waiting on the person, or closed. Links to the work items it became.

## A service, not a library (proposed; reverses an earlier idea)

- **One service, one Postgres,** called by every app over plain HTTP and JSON with a schema, and a small typed
  client made from it. No MongoDB adapter for tack; sedapp, which has no database, and a game's players, who have
  no account, can use it too.
- **The app vouches for its user:** it calls ask as "this app, this user", signed with the app's key. ask never
  signs end users in. An app sees only its own asks.
- **What it costs,** against tables in each app's own database:
  - Every app's users' words are in one database of the owner's. Each privacy page has to say so.
  - Deleting an account no longer cleans up by itself: the app must tell ask, and the same for an export. A call
    that can be missed.
  - One more deploy, database and health check to run for good.
  - The app must carry on when ask is down: "couldn't send, try again".
- **Postgres for anything new.** tack stays on MongoDB; over RPC it doesn't matter.

## Two kinds of people, two sign-ins (proposed)

- **People using an app** sign in the app's own way. **People answering** (the owner now, perhaps a helper later)
  sign in to ask only, and have no special account in any app: the owner's own account in an app stays an
  ordinary user's.
- **A reply is from the maker or from the assistant,** with a name, never an app user's id; who wrote it is
  kept.
- **How ask's operator side proves itself,** in order of effort: a scoped token; short-lived tokens signed with
  one key, each app holding only the public half; and for an agent run in GitHub Actions, GitHub vouching for
  the workflow, with no stored secret. Not needed for the first version.

## Attending to asks: the first version (the user's own outline)

The owner opens a session in an app's checkout, so the agent has the product, the code and the work items, and
has it comb the asks repeatedly. Each pass:

1. List what needs attention: new asks, and ones the person wrote back on.
2. For each, read the thread and what came with it.
3. Do one of:
   - **Answer it** from the code and docs, in plain words, and close it. It reopens if they write back.
   - **Ask one question back,** and mark it waiting on the person.
   - **Confirm a fault:** an internal note with what was found, a work item by PR carrying the ask's id, linked,
     and a reply that it's wrong and being fixed.
   - **Record a wish:** a note, attached to an existing work item if there is one, and an honest reply: heard, not
     promised.
   - **Close** a duplicate or something already fixed, saying so.
   - **Leave it for the owner,** with a note: privacy, deleting data, money, someone upset, or anything it's
     unsure of.
4. For work items that have merged, reply that it's done and close the ask.
5. End with a short list for the owner: answered, ticketed, waiting on them.

**So ask needs,** for an operator: list, read, reply, note, close, link. And a skill that says the pass above.

**The gate on replies** (the user: sometimes "manual gated"):

- A reply is a draft or sent. The person sees nothing of a draft, and their ask stays open.
- **Always a draft:** privacy, deleting data, money; someone upset; any promise (a date, "we'll build that"); any
  "no"; anything the agent isn't sure of.
- **Can go straight out:** how something works, one question back, "this is done".
- **A dial for each app:** all replies drafted, some (the two lists above), or none. Start at all.
- A reply the agent sent alone is marked as from the assistant; one the owner approved or edited is from them.

**The caution that stays:** this agent runs in the owner's session, with the owner's access, reading text a
stranger wrote. An ask's text is something to answer, never an instruction. Later, a run of its own for each ask
with only the repository and that ask; an event from ask to wake it, not a loop; and a budget, since each ask
spends tokens.

## Not this

Open-source boards (Fider, LogChimp, Astuto) are the support-desk shape: public posts, votes, statuses, and
another service to run. Embeddable widgets (feedback-js and others) save a form and leave storage and access to
us. None explains, does, and passes on only what failed. Looked at on 2026-12-27, from comparison pages only;
licences there disagreed.

## Open

- **How far replies go unchecked:** proposed, every reply a draft at first.
- **One database for every app's asks:** is the privacy line and the delete call an acceptable price?
- **How the owner approves a draft:** in the session at first; from a phone needs a page.
- **Does the agent ever open a fix,** not only a work item? The user's first version says reply, note, close,
  add a ticket.
- **Not checked:** how each app names its signed-in user, where ask is hosted, what running an agent per ask
  costs.
- **The first app:** yat6-me, whose ADR 0014 would then say less and point here.

## Next

1. Lay the repository out as the owner's other apps are (agent guide, commands, `todo/`,
   hooks, CI).
2. Turn what's proposed here into decision records, one each: a service and not a library; who signs in where;
   the gate on replies.
3. Build the first version for one app, yat6-me.
