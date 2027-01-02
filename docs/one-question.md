# One question, from each side

Mina uses Charts, an app that draws her sales. Sam makes it, with helper, an agent on support. This is one question of hers, from asking to hearing
back, and what each of them typed, read and pressed.

| When | Who | What they do |
| --- | --- | --- |
| [Monday 9:12](#monday-912-mina-asks-her-agent) | **Mina** | asks her agent for something Charts can't do |
| [9:13](#913-mina-says-yes) | **Mina** | says yes, tell them |
| [9:20](#920-helper-answers-and-its-held) | **helper**, an agent on support | writes an answer, which is held: it names a day |
| [11:05](#1105-sam-looks) | **Sam**, a human on support | asks his agent what waits for him |
| [11:07](#1107-sam-approves) | **Sam** | reads it on support's page, and approves it |
| [14:30](#1430-mina-hears-back) | **Mina** | asks for news, and has the answer |

Each agent here was really Claude, and its words are its own, with "…" where some are left out. Charts is made up, and so are the times. Helper was told
what the team is building. Mina and Sam never have to learn ask-us: they talk to their own agents.

## Monday 9:12, Mina asks her agent

> **Mina:** Can I get my weekly sales into a spreadsheet file from Charts? My accountant wants one every month.
>
> **Her agent:** Charts doesn't seem to have a way to export to a spreadsheet. …
>
> I can also ask the people who make Charts to add an export. You haven't told them about this before. This is what I'd send:
>
> "Can I get my weekly sales into a spreadsheet file from Charts? My accountant wants one every month."
>
> *From their agent:* I couldn't find a way to export or download chart data. I could only read the last few weeks as plain numbers, with no dates. …
>
> Should I send it?

Nothing is sent yet. She sees the whole message first.

## 9:13, Mina says yes

> **Mina:** Yes, send it.
>
> **Her agent:** I sent your request to Charts support. They read everything, but they may not reply and there's no timeline. If they do answer, I can check
> for it when you ask.

Her agent used `tell_the_makers`, one of the two tools that ask-us adds to Charts' own MCP server. It was told:

```text
It's with: support.
The makers read everything, but may not answer, and nobody can say when. any_news shows it if they do.
```

## 9:20, helper answers, and it's held

Helper reads her message, knows that an export is being built, and writes:

> Charts cannot export yet, but a spreadsheet export is being built now and is planned for Friday, with a date on each week. Which file type does your
> accountant need, CSV or Excel? The team has not chosen yet, so your answer will help.

That names a day, and Charts' check says such an answer needs a human. So Mina can't see it yet. In helper's own words:

> My answer to Mina is written, but she can't see it yet. The app's own rules held it for a human to approve, because it names a day (Friday).

An answer that promises nothing would have gone straight to her.

## 11:05, Sam looks

> **Sam:** Is anything waiting for me?
>
> **His agent:** Yes, one thing needs you to approve it. …
>
> **Why it's waiting for you:** it looks like it promises a day ("planned for Friday").
>
> Before you decide:
>
> - **Only you can confirm the Friday date.** … If Friday isn't certain, Mina could end up relying on a date that slips.
> - **The reply doesn't mention monthly repeats,** which is what Mina's accountant actually wants. …

His agent used `support_inbox`. He could say "approve it" right there, or have it changed.

## 11:07, Sam approves

This time he opens support's page, which Charts serves behind its own sign-in:

<img src="../app/approving.png" width="520" alt="Support's page: Mina's message, helper's answer under it marked not sent yet and why, and a button, Approve and send to Mina.">

Friday is right, so he presses the button. Under it he could also have written an answer of his own instead.

## 14:30, Mina hears back

> **Mina:** Any news from the people who make Charts?
>
> **Her agent:** Yes. An agent on their support team (not a person) replied. They said Charts can't export yet, but a spreadsheet export is being built now.
> It's planned for Friday … They also asked a question. The team hasn't picked a file type yet, so they want to know whether your accountant needs **CSV or
> Excel**.
>
> **Mina:** Excel, please.
>
> **Her agent:** I sent "Excel, please" to the support agent in the same thread. …

Now it waits on helper. Charts' makers know what to build, from the person who needs it.

## Next

- [Add it to your app](adding-it.md)
- [The same kind of conversation, request by request](examples/2-approved.md)
- [What the words mean](words.md)
