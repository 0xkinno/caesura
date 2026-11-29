# PITCH

For the finalist session. Every number is in `docs/FACTS.json`.

## 20 second hook

You are across a table from someone, and your phone group has just sent twenty three messages. On most glasses every one lands in your
eye while they are mid sentence, and they watch your eyes drift. CAESURA keeps your Telegram quiet while people talk, using the
microphone's own sense of who is speaking. Then, in the pause, it shows the one message that matters, and one tap on the ring answers it.

## 60 second live moment (simulator, or `/desk`)

1. Start the conversation clip. Say out loud: "The display is empty. That is the product." Point at the small line, `// 3 held`.
2. A pause comes. One card: who, which chat, what they said, a drafted reply. "Read and write in one glance."
3. Tap. "Four seconds to change my mind." Let it send. "From my own account, threaded."
4. Press the stale message button before a tap. "A message landed after the card appeared. The send is refused and the card shows what changed."
5. Speech resumes while a card is up. "Gone in two windows. It waits for the next pause."

## 30 second proof

97.4 hours of real meetings (AMI). With show on arrival, a message sits on your display while someone speaks for 113 seconds per
hour. With CAESURA, 2.2 seconds. Then the misses, said first: on loudness alone we are at 10.0%, a hair over our own 10% bar, so we
do not claim it. Speaker labels did not lower the rate, they cut the number of cards. Only 23% of pauses last the full four seconds,
and the median wait is 340 seconds in dense meetings. Named senders and words get through at once. All of it is on `/proof`.

## Q&A bank

- **Does it record conversations?** No. PCM is reduced to loudness, crossing rate and the host's speaker label in 30 ms windows, in
  memory, and discarded. No transcript of anyone else is made. Only the wearer's own held-to-speak reply goes to speech to text.
- **What if the simulator has no speaker role?** It never has one. The energy path is the default and is what the simulator shows.
  Role awareness is an enhancement for glasses. The replay measures both, and says it did not lower the rate.
- **Why not just mute notifications?** Muting loses the two messages that matter and is a decision you must remember to make.
  CAESURA decides the moment, not the volume, and named senders always get through.
- **Why Telegram first?** The track asks for it, groups are where work coordination already lives, and a user account gives real
  replies as yourself, with no server holding your messages.
- **Who pays?** G2 owners who live in messaging at work: operations, sales, founders. A team plan for companies that coordinate on
  Telegram. The Even Hub store listing first.
- **Battery?** Glasses microphone streaming has a cost. The phone microphone mode keeps the pause finder and loses speaker labels.
  No hardware figure has been measured yet.
- **Is the reply safe?** It is bound to the chat state you saw. Any change refuses and re-renders. 4 second undo, 60 second retract.
  Model drafts cannot contain links, mentions, phone numbers, addresses, money amounts or claims that something was done.
- **What did not work?** The misses table on `/proof`. The collapse rule changed from one window to two after we found that tapping
  the glasses makes a click the microphone hears. The first full replay exposed a real bug that we fixed and kept the evidence of.
- **Not observed yet?** A real Telegram login and send, and Widgets and notify on glasses. See `docs/EVIDENCE.md`.
