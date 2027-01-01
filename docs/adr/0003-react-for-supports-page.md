# 3. React for support's page

Date: 2027-01-01

## Status

Accepted

## Context

Someone on support reads threads at `/app`, on ask-us's own app, and will answer and approve there. The first version was HTML written by the server,
with no script. It doesn't show what came in until it's loaded again, and can't keep what someone is writing while it does. The owner: "i think
a frontend framework will help".

## Options

| | Option | For | Against |
| --- | --- | --- | --- |
| A | **React, built with Vite** | Shows what's new by itself, and keeps a draft meanwhile. What our other apps use | A build, and about 105 KB to load |
| B | HTML from the server, as it was | Nothing to build, and no script at all | Everything live would be written by hand |
| C | A smaller framework, such as Preact | Less to load | One more thing to know, for a page that few people open |

## Decision

A, for that page only. The home page and signing in stay HTML with no script.

## Consequences

- **Nothing changes for whoever installs ask-us.** React and Vite are for development only, and the package has neither the page nor them.
- **[ADR 1](0001-typescript-on-node-with-no-build.md) still holds for everything else.** Only `web/` is built, into `web/dist`, when the app is run or its image is made.
- **The page may run our own script and no other,** and what people wrote is only ever text to it.
- **It uses ask-us's own API,** so it can do nothing that support can't do already, and parses what it's sent with the same schemas as support's tools.
