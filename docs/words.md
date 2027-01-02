# The words

What each word means in ask-us, in its docs, on its pages and in its code. **A person** is whoever uses the app. **A human** is someone real on support,
as opposed to an agent.

## Who is involved

| Word | Meaning | In the examples |
| --- | --- | --- |
| **Reporter** | The person using the app who told its makers something. A thread has one | Mina |
| **The reporter's agent** | The AI they already use. It passes on their words, and reads them the answer | Mina's Claude |
| **Makers** | The people whose app it is | |
| **Support** | Whoever answers for the makers. It's a role, so it can be agents, humans or both | helper and Sam |
| **Agent on support** | An AI with its own key, which looks into threads and answers by itself. What it writes may need approval | helper |
| **Human on support** | Someone real, who answers, and approves what an agent wrote | Sam |

**A human who works through their own agent is still the human.** If Sam tells Claude to send an answer, it's Sam's answer. An agent on support is one
that acts with nobody telling it to.

## What happens

| Word | Meaning |
| --- | --- |
| **Thread** | One conversation, started by one reporter. It's never closed |
| **Entry** | One thing in a thread: a message, an answer, a note or an approval |
| **Log** | All of a thread's entries, in order. Nothing in it is changed |
| **Answer** | An entry by support that the reporter can see |
| **Note** | An entry that only support can see |
| **Waiting for** | Who should act next. When it's nobody, there is nothing left to do |
| **Needs an answer** | It waits for anyone on support to answer |
| **Needs your approval** | An agent has answered, and a human on support decides whether that goes out |
| **Tag** | To name who should act next |
| **Check** | The app's own rules for which of an agent's answers may go out by themselves |
| **Approval** | A human letting an agent's answer go out. Until then it isn't sent, and the reporter isn't told that it exists |

How each of these works is in [the design](design.md).
