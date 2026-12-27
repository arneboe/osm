# Workflows: from the empty room to the finished system

**Read this when** you plan a session or run out of time.

## The order, and why

Every step rests on the one before it:

| Step | Why here |
|---|---|
| 1. Verify | A wrong cable makes every later step wrong |
| 2. Place and aim | Only this can change one seat without the others |
| 3. Limiters and high passes | Before anything gets loud |
| 4. Each speaker alone: EQ | Filters near the crossover turn the phase, so they come before the delay |
| 5. Levels of the groups | The level decides at which frequency two speakers meet |
| 6. Sub to top: delay and polarity | Needs 4 and 5 finished |
| 7. More zones, one after the other | Biggest first |
| 8. Tone of the whole system | Same EQ on everything keeps the alignment |
| 9. Listen, verify, store | |

Almost all sources agree on this order [W01](sources.md#w01) [W03](sources.md#w03) [W04](sources.md#w04) [B13](sources.md#b13) [G03](sources.md#g03). The disagreement is about whether time or EQ comes first. The common ground: **EQ of each part, then time, then EQ of everything together** [W09](sources.md#w09).

**If you go back, repeat what follows.** Raising the subs by 10 dB in one example moved the crossover from 92 to 150 Hz, and the alignment was gone [W09](sources.md#w09).

---

## A. Complete tuning of a club (half a day)

### 0. Ask first
- What kind of music, how loud, how many people? What must stay quiet: bar, entrance, neighbors? [G09](sources.md#g09)
- Which speakers and amps, exact models? Which DSP output feeds what?
- Room: length, width, height, hard and soft surfaces, where people dance, where the DJ stands.
- What annoys people today? That is the test at the end.

### 1. Verify
Details in [signal-path.md](signal-path.md). Sources [N06](sources.md#n06) [N26](sources.md#n26) [W09](sources.md#w09). Quiet at first.

- [ ] Rigging and stands safe, vents and horns free
- [ ] Save the DSP, note the amp settings, take photos of the wiring
- [ ] Each output alone: the right speaker, all its drivers, no hum, no rattle
- [ ] **Left is left** at the DJ mixer, all outputs same level left and right
- [ ] Polarity: speakers of the same kind next to each other get louder together
- [ ] Several subs: add one after the other, each must make it louder
- [ ] Slow sine sweep 30 to 150 Hz, moderate level: rattling doors, lamps, ceiling
- [ ] Noise floor measured

- [ ] Amps on last, off first
- [ ] Mixer of the DJ: loud music without red lights, before anything is turned up behind it

### 2. Look at placement
With [placement-and-room.md](placement-and-room.md). Moving a sub by 1 m can do more than all filters together. Do it now, not at the end.

### 3. Protection
High passes and limiters with [limiters-and-level.md](limiters-and-level.md).

### 4. Each type of speaker alone
On axis, reflections cut off. EQ only what belongs to the speaker. Check the crossover between woofer and tweeter **at listening height and at several positions**: we had a speaker that was flat on axis and had a dip of 5 to 15 dB where people stand.

### 5. Sub level
Set the level by ear or target curve before the delay. Decide now how much bass there should be.

### 6. Sub to top
With [sub-top-alignment.md](sub-top-alignment.md). Then check: the sum is louder than each alone over the whole crossover range.

### 7. Further zones
With [zones-and-delays.md](zones-and-delays.md): fills, second pair, bar, DJ monitor. Measure what the main system already delivers there. The zone only adds what is missing.

### 8. The whole room
Left and right separately, 5 to 8 positions each. Few broad corrections, then the target curve, with [eq-and-targets.md](eq-and-targets.md).

### 9. Verify
- One old and one new position: does the change match the calculated filter?
- Everything on, walk everywhere, with music, at show level.
- Do the limiters react as planned?

### 10. Store
Preset, backup, short report: what was found, what was changed and why, what remains and cannot be fixed electronically.

Also store for the next visit: left and right at mirrored places, and one curve per zone. With them, a fault can be found in minutes [K01](sources.md#k01).

### 11. With people
A full room absorbs highs far more than bass [R02](sources.md#r02). Listen again when it is full: a little less or more highs, sub level. Don't start measuring all over again.

---

## B. 30 minutes

For a room you know or a rig with factory presets. After [W03](sources.md#w03) [W09](sources.md#w09):

1. **5 min** verify: every output, left/right, a known song.
2. **8 min** main system, one side: 3 positions (front, middle, back). 1 to 3 filters. Copy to the other side.
3. **8 min** sub: level, then delay and polarity with the mic on the floor.
4. **5 min** fills: level and delay where they meet the main system.
5. **4 min** music, walk around, store.

Start with the system that covers the most people. If a single EQ takes longer than a few minutes, you are working on something that EQ can't solve [W09](sources.md#w09).

## C. 10 minutes

After [W02](sources.md#w02) [W07](sources.md#w07):

1. Known song: is something broken, swapped, missing?
2. One side on axis: only the one or two largest deviations that are also there at a second position.
3. Sub polarity: normal or inverted, what is louder in the crossover range? Choose louder.
4. Walk around with music. Level of sub and fills by ear.

What you skip: exact delays, room average, target curve. Say so.

## D. Without a measuring system

After [W07](sources.md#w07) [G05](sources.md#g05) [G08](sources.md#g08):

1. Play a reference song on good headphones, then on the PA. Note the differences.
2. Main system first, subs off. Then add subs until the song is balanced again.
3. Delays from the tape or laser: 2.9 ms per meter. Between sub and top only as a start ([sub-top-alignment.md](sub-top-alignment.md), method 5).
4. Fills with a high pass at 250 to 400 Hz.

In one comparison, tuning by ear came within about 1 dB and 3 ms of the analyzer, done by a very experienced person [W06](sources.md#w06). The analyzer mostly gives certainty and speed.

---

## Rules during the work

- **Change one thing at a time,** and measure before and after.
- **Expect a result.** If a filter of -4 dB changes the measurement by -1 dB, something is wrong: wrong output, moved mic, another speaker is louder there.
- At the end, corrections of 1 to 1.5 dB and 1 to 2 ms are normal. If you need more, an earlier step was wrong. Go back [W04](sources.md#w04).
- More than 3 or 4 filters for one speaker: look for the cause in placement, crossover or hardware [B13](sources.md#b13) [W09](sources.md#w09) [N07](sources.md#n07).
- Never touch the system EQ while somebody mixes or plays [W09](sources.md#w09).
- **Decide for most people,** not for the mixing desk. If a bad place can't be avoided, move it to where nobody stands: an aisle, a wall [K01](sources.md#k01).
- **Everything costs something.** All speakers on one spot: maximum level there, large differences elsewhere. Spread out: even, but less level [K01](sources.md#k01). Say which one you chose.
- An overloaded system is worse than one with a few combs [K01](sources.md#k01).
- **Do nothing** is an allowed result. If it sounds good and measures plausibly, leave it [O08](sources.md#o08).
- Plan the positions on a sketch so that every position answers several questions. Walking costs the most time [N26](sources.md#n26) [W09](sources.md#w09).
