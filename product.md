# ask-us: what it is

When an app can't do what someone needs, their agent has somewhere to take it, and can bring back an answer.

The person's agent says what was needed, in the person's words. On the app's side, support looks into it and answers:
an agent, a person, or both together. An agent can answer by itself, and the app decides which answers a person must
approve first. Nobody using the app opens anything new.

**Status:** draft. The first loop is built ([how it works](docs/design.md)), and the rest is in [todo/](todo/README.md).

## The moment it's for

You've connected your agent to an app. You ask for something, and the app can't do it. Your agent tells you so, and
that's the end of it. There is nowhere to say "I needed this".

It's the same when something is broken, or when a number makes no sense and the docs didn't help. To tell anyone,
you'd have to stop what you're doing, find a support page, perhaps make another account, and explain it all from the
start. So most people don't, and the people who make the app never find out.

## An agent answers, a person approves

An agent can answer in minutes, at any hour. It can also promise a date nobody agreed to, or be talked into something by what it
reads. Checking every answer yourself is safe, and then you're the support team again.

**So the app decides which answers need a person, and only those wait.**

    Mina      My chart is empty.
    helper    Our bug, sorry. A skipped day draws nothing.            goes out by itself
    Mina      When will it be fixed?
    helper    By Friday.                                              needs approval: it promises a date
    Sam       approves it, writes another answer, or sends it back
    Mina      hears whatever Sam let out, through the same agent

- **It starts strict.** Until the app says what may go out, every answer from an agent needs a person.
- **It loosens as you trust it.** The log shows what was approved as it was, so you can see what no longer needs you.
- **Mina is never told that something is waiting,** only what support decided to say.
- **No check catches everything.** It's as good as the app's own rules, so an app loosens them one at a time.

It isn't only for agents. A person who may write but not answer, such as someone new, needs approval in the same way.

## What makes it different

**The whole round trip, without leaving the app.** The person's own agent sends what was needed, and brings the answer
back.

| | Reaches the makers from the person's agent | The answer comes back the same way | Stays in the app | Yours to run |
| --- | --- | --- | --- | --- |
| A support desk | rarely | no, by email or its own site | no | rarely |
| A feedback widget or voting board | no | rarely | partly | sometimes |
| A hosted feedback tool for agents | yes | not that we found | yes | rarely |
| **ask-us** | **yes** | **yes** | **yes** | **yes** |

### For whoever runs the product

Hear what you'd never have heard, and be able to answer it.

| Today | With ask-us |
| --- | --- |
| Someone's agent says "the app can't do that", and you never know | You get it at that moment, in their words, with what it's about |
| They have to find a support page and explain it again | Their agent sends it, with their yes |
| An answer needs a support team | An agent looks into it and answers, and a person approves what's risky |
| A ticket is closed, whether or not it helped | Nothing closes. They answer back in the same place |
| What to build next is a guess | What's missing or broken most is a question you can ask the log |

### For whoever builds it

One route to add, and it doesn't tangle with your app.

| Usually | With ask-us |
| --- | --- |
| Copy your users into another system, and keep them in step | No users to copy: the app says who is asking, on each request |
| Another vendor holds what your users said | It stays in a database you run |
| A widget or an SDK in every client | One route on the server, and one line for agents: two tools in the app's connector, or a connector of its own |
| Statuses and workflows to set up | A log that is only added to, and who it's waiting on |
| Tied to one framework | An HTTP API, with a small TypeScript client if you want it |
| Support access is all or nothing | Each agent or person may answer, or needs approval, and the log shows who did what |

**What it costs:** one more service to deploy, back up and upgrade for each app.

Each part exists somewhere. What we didn't find is all of it in one project
([what we looked at](docs/design-discussion.md#what-exists-already)).

## Who's at each end

```mermaid
flowchart LR
  person(["Person"]) <--> agent["Their agent"]
  agent <--> app["The app"]
  app <--> askus["ask-us"]
  askus <--> sa["Support: agents"]
  askus <--> sp["Support: people"]
```

| | The person's agent | Support, an agent or a person |
| --- | --- | --- |
| Works for | The person using the app | The people who make it |
| Knows | What the person was trying to do, and the app's docs | What was said, who said it, the product and its code |
| Can | Send what they said, add to it, read replies | Read what they were asked about, or everything if set to, look into it, sort it, draft, and reply if allowed to |
| Can't | See notes, drafts or anyone else's | Change what the person said, or anything already in the log |
| Needs a yes for | Anything it sends | An agent's reply, when it needs a person's approval |

A page or a button in the app can do what the person's agent does, for someone without one.

**Support is a role, not a kind of worker.** An app can have one agent, one person, or several of each on the same
feedback. Each is known by name, and is allowed to answer or not. What someone who may not writes to the person always needs approval.
An agent starts that way, and the app's owner can let it answer when they trust it to. Even then, every answer it writes is
[checked first](#an-agent-answers-a-person-approves).

## What it's like

```mermaid
flowchart LR
  need(["Something is needed"]) --> tried["The app and its docs can't help"]
  tried --> yes{"Tell the makers?"}
  yes -->|yes| sent["Sent, in the person's words"]
  yes -->|no| none(["Nothing is sent"])
  sent --> look["Support looks into it"]
  look --> reply["A reply, through the same agent"]
  reply -->|"not quite, or again later"| sent
```

### Something is missing

    You      Export this to a spreadsheet.
    Agent    The app can't export. Want me to tell the people who make it?
    You      Yes, I need it for my doctor.
    Agent    Sent: "Export this to a spreadsheet. I need it for my doctor."

### Something is broken

    You      My chart is empty, but I logged all week.
    Agent    Your logs are there, so the chart looks wrong, not your data.
             Want me to tell the people who make the app?
    You      yes
    Agent    Sent: "My chart is empty, but I logged all week."
             Included: your name, the chart page, app version 4f2a.

### You have a question the docs don't answer

    You      Is my data ever shared with anyone?
    Agent    The docs don't say. Want me to ask the people who make it?
    You      yes
    Agent    Sent: "Is my data ever shared with anyone?"

### Hearing back

    You      Any news on that chart?
    Agent    Yes, from Sam: "Our bug, sorry. Fixed later today."

    You      Tell them thanks, but it's also empty on my phone.
    Agent    Added to what you said before.

### Coming back to it

    You      That chart is empty again.
    Agent    You told them about this in October, and they fixed it then.
             Want me to add to that?
    You      yes
    Agent    Added: "That chart is empty again."

### With no agent

    +--------------------------------+
    |  Tell us                       |
    |  [ The chart is empty        ] |
    |  Sends: this page, version     |
    |                       [ Send ] |
    |                                |
    |  You said                      |
    |  "Is my data ever shared?"     |
    |    No, never. Only you can     |
    |    see it.                     |
    +--------------------------------+

## What the person's agent can count on

1. **It's already there.** Two tools beside the app's own, on the connection it already has: one tells the makers, one
   reads what came back. Nothing to install, find or sign in to.
2. **It knows when to use them.** The tools say so: the docs and the app's other tools didn't get the person what they
   needed. Not after every error, and never to ask for a rating.
3. **It needs only the person's words.** No category, no priority, no form to fill in. What it's about goes along as
   references.
4. **Every answer says what happened** and what to do next: kept, and quoted back; too many today, and when to try
   again; not reachable, so nothing was sent.
5. **Trying again is safe.** The same message sent twice is kept once.
6. **What it reads back is only that person's,** and only what's meant for them.

## What the person can count on

- **They never go somewhere else.** No support site, no other app, no new account.
- **Nothing is sent without their yes,** and they see exactly what was, even when their agent noticed the problem first.
- **Only the app's support sees it.** It's kept beside the app and goes when their account goes.
- **Nothing is ever closed on them.** There is no "your ticket has been closed", and no time after which it closes
  itself. They can pick a thread up a year later, in the same place, with everything already said still there.
- **They know who answered.** Every reply says whether it's from a person or an agent.

**What isn't promised:** that every message gets a reply, or that what was asked for will be built. The tool's answer
says so.

## What support gets

What their users need them to know, in the users' own words, already looked into:

    Sam      What came in this week?
    Agent    Broken    The chart is empty after a skipped day    4 people
                       Cause found. Draft: "Our bug, sorry. We're fixing it."
             Missing   Export to a spreadsheet                   2 people
             Unclear   How the weekly score is worked out        3 people
    Sam      Approve the first. I'll answer the second myself.

An agent on support reads what comes in, with the product and its code at hand, works out what's going on, and drafts a
reply or sends it. A person can do any of it instead, or take over halfway: the log shows whoever comes next what has
been done. An app with neither a support desk nor a support team can still answer.

## What it assumes

The app has product docs and an API reference, and they've already been tried. ask-us starts where those didn't help.

## The first version

**It works when** an agent meets something an app can't do, tells the makers with the person's yes, support
looks into it, a person approves the answer if it needs that, and it comes back through the same agent.

Later, not now:

- Being told there's a reply without asking.
- After a fix, being asked whether it helped.
- Telling the makers at once when the app is down.
- Screens for people on support, and signing in with OIDC. Until then they use the API with a username and password, or
  an agent of their own.
- A "tell us" box in the app, for someone with no agent.
- Telling support that something is waiting. At first they look, or an agent runs on a schedule.

## Not this

A hosted service, voting boards, live chat, ticket numbers and statuses, satisfaction surveys, or queues and rotas for a support team.

## How it works

Each app runs its own ask-us behind it. The app passes requests on to it from its own host, and
configures its copy in code. The design is in
[docs/design.md](docs/design.md).
