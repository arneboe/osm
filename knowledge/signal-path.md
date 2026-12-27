# Signal path: wiring, polarity, gain, hum

**Read this when** you check a system before tuning, or a fault is not acoustic. All of this comes before the first EQ.

A verified system without tuning is better than a tuned one that was never verified [K01](sources.md#k01). One example from the books: a cluster had a step of 6 dB in one range. People tried to EQ it for a long time. The cause was one open wire in a balanced cable [K02](sources.md#k02).

## 1. How to check anything

Write down five things: question, method, unit, **expected result**, result [K01](sources.md#k01). Without the expectation, every number looks fine.

Order: first the measuring system itself (loop cable gives a flat line), then the electronics, then each speaker alone, then pairs, then the left side against the right side.

**Two directions for finding a fault** [K03](sources.md#k03):

| Fault | Search | Why |
|---|---|---|
| **No signal** | From the source to the speaker | The first point without signal is the fault |
| **Unwanted signal** (hum, hiss, distortion) | From the speaker back to the source | Unplug the input: still there? Then it is created behind this point |

Change one thing at a time.

## 2. Switching on and off

- **Amps on last, off first.** Everything before them makes pops, and the amps would amplify them [K03](sources.md#k03).
- Several large amps: one after the other. The inrush current of all at once trips the fuse.
- Never plug or unplug a signal cable while the amp is on. This matters most for active tweeters.

## 3. Polarity

Two questions that are often mixed up:

1. **Are all speakers of the same kind equal?** This must always be true.
2. **Sub against top:** no fixed rule. It depends on filters, boxes and distance, so measure it ([sub-top-alignment.md](sub-top-alignment.md)) [K02](sources.md#k02).

| Test | How | Good for | Limits |
|---|---|---|---|
| **Side by side** | Two equal speakers next to each other, mic on the middle line. Second one on: **+6 dB** | Everything, the most reliable one | Speakers must be movable |
| **Phase curve** | Measure both at the same distance. Same magnitude, phase 180° apart over the whole range: one is reversed | Installed systems | Reference by cable, same delay in the analyzer |
| **Battery** | 1.5 to 9 V briefly at the speaker cable, amp unplugged: cone must move **outwards** | Woofers | **Never at tweeters, active boxes or electronics.** Some manufacturers wire it the other way round, and a repair can turn it |
| **Polarity tester with a click** | Follow the instructions | Cables and electronics | With speakers often wrong: crossover, narrow range and room confuse it. Never while other speakers play [K01](sources.md#k01) [K02](sources.md#k02) [K03](sources.md#k03) |

- The magnitude alone shows that something is reversed, but not which part. The phase shows it [K02](sources.md#k02).
- **One of four subs reversed: -6 dB**, as much as two subs less (**Physics**). In a tight block, the others also push its cone, and it can break from excursion [K03](sources.md#k03).
- Coax and two-way boxes: check each way by itself.

## 4. What typical wiring faults look like

| Measured | Likely cause |
|---|---|
| **Exactly 6 dB less**, phase unchanged | One leg of a balanced line is open, or an unbalanced connection |
| 180° over the whole range | Swapped wires, or a device with pin 3 hot |
| Highs only, or lows only | A way is muted, a driver is broken, two cables swapped. **Swapped ways destroy tweeters**: check active boxes quietly |
| Side fine alone, thin together | Polarity left against right |
| Low coherence that changes when the cable moves | Bad contact |
| Much hiss, clip lights long before full power | Gain structure |

## 5. Gain structure

**Goal:** every device reaches its limit at about the same moment, and the noise stays low. The smallest headroom in the chain counts, not the average [K03](sources.md#k03).

- Average level to peak: allow **15 to 20 dB** for music, at every stage [K01](sources.md#k01) [K03](sources.md#k03).
- **Overload is not repaired further down.** If the channel or the sum in the DJ mixer clips, turning down the master, the DSP or the amp only makes the distortion quieter [K03](sources.md#k03). In a club this is the most frequent cause of harsh sound: look at the lights of the mixer first.
- Gain early, attenuation late. Hiss without music usually comes from too much gain behind the source: turn down the amps, then use more level in front of them.
- Consumer devices (-10 dBV) are nominally 12 dB quieter than studio level (+4 dBu). A loud mixer into a consumer input clips **before** its volume control.
- Digital devices with ±20 dB switches: the wrong position costs headroom or adds noise.
- **Turning down the amp does not reduce its power.** It needs more input for full power, but still reaches it. And it moves the threshold of a limiter in the DSP ([limiters-and-level.md](limiters-and-level.md)).

**Amps with the same knob position do not have the same gain.** Many have the same sensitivity instead, so a larger one amplifies more (**Physics**, for full power at 0.775 V input and 8 Ω):

| Power | Gain |
|---|---|
| 100 W | 31 dB |
| 400 W | 37 dB |
| 1000 W | 41 dB |

So: read the gain in the manual, or measure it with a 60 Hz sine and a voltmeter. For the ways of one box, equal gain makes everything easier to understand, because then the DSP alone decides on levels [K02](sources.md#k02).

**Check the mic side as well.** Overload almost always happens in the preamp, not in the mic [K03](sources.md#k03).

## 6. Speaker cables

Loss with copper cable, both wires counted (**Physics**):

| Length | Cross-section | 8 Ω | 4 Ω |
|---|---|---|---|
| 10 m | 1.5 mm² | 0.2 dB | 0.5 dB |
| 10 m | 2.5 mm² | 0.15 dB | 0.3 dB |
| 20 m | 2.5 mm² | 0.3 dB | 0.6 dB |
| 20 m | 4 mm² | 0.2 dB | 0.4 dB |
| 30 m | 2.5 mm² | 0.4 dB | 0.9 dB |
| 30 m | 4 mm² | 0.3 dB | 0.55 dB |

- The loss is not equal at all frequencies, because the impedance of the speaker is not. Long thin cables therefore also change the tone a little, and the amp controls the cone less.
- Practical rule: 2.5 mm² up to 20 m, 4 mm² above or for 4 Ω subs. Better: amps close to the speakers.
- Several boxes on one amp channel: parallel, not in series. In series, one broken driver silences all of them [K03](sources.md#k03).
- **Real impedance** may be lower than printed, about 80 % of it at the minimum [K08](sources.md#k08).
- No jack plugs for speakers. They short the amp while being plugged in.

## 7. Hum and interference

| Sound | Likely cause |
|---|---|
| Deep hum, 50 Hz | Ground loop, transformer next to a sensitive cable |
| Buzz, 100 Hz and many harmonics | Ground loop, dimmers |
| Buzz only in the tweeters | Amp of the tweeters or its cable. If it came from the source, the woofers would hum too [K03](sources.md#k03) |
| Hiss | Gain structure |
| Crackle | Contact, cable, dirty control |

What helps, in this order:
1. All audio devices on the same phase, light and motors on another one.
2. Balanced cables everywhere.
3. A DI box or a transformer at the laptop and DJ mixer.
4. Open the shield of a balanced **signal cable** at one end only.
5. Signal cables away from mains and speaker cables, crossing at right angles.

> **Never remove the protective earth of a mains plug**, although older books show adapters for it. In case of a fault, the housing of the device or the metal of a mic is live. This can kill.

A very high oscillation, for example from output and input lines in one multicore, can be **inaudible and still burn tweeters** [K03](sources.md#k03). Sign: hot amp, limiter working without music.

## 8. What broke, and why

After [K03](sources.md#k03). Useful before a new driver gets the same treatment:

| What you see | Cause | What to change |
|---|---|---|
| Voice coil burnt, dark wires | Too much **average** power for too long | RMS limiter, level, more speakers |
| Coil jumped out of the gap, surround or spider torn | Too much **excursion**: very low signals, one peak, reversed speaker in a block | High pass, peak limiter, polarity |
| Tweeter diaphragm shattered | A hard peak, or low frequencies on the tweeter | High pass, swapped cables, pops |
| Tweeter burnt, looks fine | Clipping, sine, oscillation | Limiter, gain structure |
| Cone not centered at rest | DC voltage from the amp | Repair the amp first |
| Scraping when pushed gently by hand | Coil rubs: fallen, badly mounted, overheated | Replace |

**Slow sine sweep, moderate level:** buzzing, whistling air leaks and loose screws show up immediately. If it buzzes, find out whether it is the box or the lamp above it: hold the part, or repeat in another place.
