# Basics: why sound adds up or cancels

**Read this when** you want to know the reason behind a rule, or need a formula. All tables here are **Physics** and were calculated for this folder.

## 1. Two sources with the same signal

What the sum does depends on two things only: the phase difference and the level difference at the mic, separately for every frequency.

**Same level, different phase:**

| Phase difference | Sum compared with one source |
|---|---|
| 0° | +6.0 dB |
| 30° | +5.7 dB |
| 60° | +4.8 dB |
| 90° | +3.0 dB |
| 120° | 0 dB: the second speaker brings nothing |
| 150° | -5.7 dB |
| 170° | -15 dB |
| 180° | complete cancellation |

This table is the reason for most rules in this folder:

- **Up to 60° is good enough.** Perfect alignment would only give 1.2 dB more.
- **120° is the limit.** Beyond that, the second source makes it quieter. Two thirds of all phase angles add up (the 240° window from -120° to +120°), one third cancels.
- **Cancellation is much deeper than addition is high.** Avoiding dips matters more than finding the last dB.

**Different level, best and worst phase:**

| Level difference | Best case | Worst case |
|---|---|---|
| 0 dB | +6.0 dB | complete cancellation |
| 3 dB | +4.6 dB | -10.7 dB |
| 6 dB | +3.5 dB | -6.0 dB |
| 10 dB | +2.4 dB | -3.3 dB |
| 15 dB | +1.4 dB | -1.7 dB |
| 20 dB | +0.8 dB | -0.9 dB |

**How uneven does it get?** Distance from the highest peak to the deepest dip, when time and frequency run through all phases: 3 dB of level difference: 15 dB. 6 dB: 10 dB. 10 dB: 6 dB. 15 dB: 3 dB.

- Phase matters **within about 10 dB** of level difference. Outside, the louder one decides.
- So there are two ways to protect two sources from each other: bring them in phase, or make one clearly louder. The second is called isolation, and it is what angling speakers apart or using steep crossovers does [B07](sources.md#b07) [R05](sources.md#r05).

### The five zones
McCarthy sorts every pair of speakers by these two numbers. It is a quick way to say what can be done at a place [K01](sources.md#k01):

| Zone | Level difference | Phase | What happens | What to do |
|---|---|---|---|---|
| **Coupling** | small | within 120° | Only addition | Wanted: subs, sub to top |
| **Cancellation** | small | 120 to 180°, steady | Only loss | Polarity, delay, other position |
| **Combing** | below 4 dB | runs through all angles | Deep dips, different at every step | Avoid: angle, level, distance |
| **Combining** | 4 to 10 dB | runs through all angles | Ripple up to about ±6 dB | Acceptable at the edge |
| **Isolation** | above 10 dB | does not matter | Ripple below ±3 dB | Wanted between tops |

**The rule behind it:** if two sources are equally loud, they must arrive together. The more they differ in time, the more they must differ in level. Bass always ends up in one of the first two zones, because the waves are long. Highs only work with isolation.

**Signals that are not the same** (two different instruments, left and right of a wide stereo mix) add up to +3 dB, without combing.

## 2. Time, phase and distance

| Wanted | Formula | Example |
|---|---|---|
| Wavelength | λ = 343 / f | 100 Hz: 3.43 m |
| Travel time | t = distance / 343 | 1 m: 2.9 ms |
| Phase from time | φ = 360 · f · t | 1 ms at 100 Hz: 36° |
| Time from phase | t = φ / (360 · f) | 60° at 80 Hz: 2.1 ms |
| Time from the slope of the phase | t = Δφ / (360 · Δf) | Phase differs by 0° at 80 Hz and 60° at 120 Hz: 4.2 ms |

**How much is 60°?** This is the tolerance for an alignment:

| Frequency | Time | Distance |
|---|---|---|
| 80 Hz | 2.1 ms | 71 cm |
| 100 Hz | 1.7 ms | 57 cm |
| 120 Hz | 1.4 ms | 48 cm |
| 1 kHz | 0.17 ms | 6 cm |
| 2 kHz | 0.08 ms | 3 cm |

Half a meter does not matter between sub and top. Between woofer and tweeter, 3 cm do.

**Polarity is not delay.** Inverting turns every frequency by 180°. A delay turns high frequencies more than low ones. They look the same at one frequency and different everywhere else. That is why a sine tone cannot tell them apart ([sub-top-alignment.md](sub-top-alignment.md)).

## 3. Reading a phase curve

- **Falling from left to right:** the signal arrives later than the reference. The steeper, the later.
- **Flat:** arrives together with the reference.
- **Rising:** arrives earlier than the reference delay that was set, for example when the analyzer locked to a reflection.
- **Curves of two speakers lie on top of each other:** they arrive together, in this frequency range.
- **Parallel, but 180° apart:** same time, opposite polarity.
- **They cross at one frequency with different slopes:** in phase only there. One is a whole or half cycle late [W09](sources.md#w09).
- Jumps from -180° to +180° are only the edge of the display.

Real speakers don't have flat phase in the bass. High passes, low passes and the box itself delay low frequencies. A sub typically looks "late" even right next to the top. That is why the tape measure alone is not enough.

**Group delay** is the slope of the phase expressed in ms. At the crossover frequency, the difference between the group delays of sub and top is the time difference that is left [G06](sources.md#g06).

## 4. Reflections and comb filters

A reflection is a second source that arrives later. With a path difference of d meters:

- first dip at 343 / (2·d) Hz, more dips at 3, 5, 7 ... times this frequency
- peaks in between at multiples of 343 / d

| Path difference | Delay | First dip |
|---|---|---|
| 0.5 m | 1.5 ms | 343 Hz |
| 1 m | 2.9 ms | 172 Hz |
| 2 m | 5.8 ms | 86 Hz |
| 4 m | 11.7 ms | 43 Hz |

The dips move as soon as you move, because the path difference changes. **An EQ for them is only right at one spot** [O04](sources.md#o04) [O02](sources.md#o02).

A wall behind a sub at distance d makes a path difference of 2·d, so the first dip is at 343 / (4·d) ([placement-and-room.md](placement-and-room.md)).

## 5. Distance and level

- A point source loses **6 dB per doubling of distance** outdoors. Indoors it is less, because reverberation fills in.
- **Two equal speakers do not always give +6 dB.** Between +3 dB (highs, arriving with random phase) and +6 dB (in phase, on the axis). Plan with 3, take the rest as a gift [K03](sources.md#k03).
- **Twice as loud** for the ear is about +10 dB, not +6 dB [N07](sources.md#n07).
- +3 dB needs twice the amplifier power, +6 dB four times, +10 dB ten times.
- Audience area front to back: if the last row is 4 times as far as the first one, the difference is 12 dB. This is why speakers are mounted high: it makes the distances more equal.

## 6. Rooms

| Wanted | Formula |
|---|---|
| Room mode between two parallel walls | f = 343 / (2·L), and multiples |
| Schroeder frequency: below it, single modes dominate | f ≈ 2000 · √(T/V), T in seconds, V in m³ [P07](sources.md#p07) |
| Simple alternative without reverberation time | f ≈ 3 · 343 / smallest dimension [O02](sources.md#o02) |

Example, room of 300 m³ with T = 0.8 s and a ceiling of 3.5 m: Schroeder 103 Hz, alternative 294 Hz. The two formulas answer slightly different questions. In practice: **below about 100 Hz never trust a single position, from 100 to 300 Hz be careful** (Inference).

**How much does a wall add in the bass?** Books give two different answers for a speaker at a wall, and both are right:

| View | One surface | Two (edge) | Three (corner) | When |
|---|---|---|---|---|
| Pressure at a place in the open | +6 dB | +12 dB | +18 dB | Speaker much closer than ¼ wavelength to the surfaces, no other reflections |
| Same power into a smaller space [K03](sources.md#k03) | +3 dB | +6 dB | +9 dB | Usual shortcut, closer to what remains in a room |

Neither applies to mids and highs. There, a wall is a mirror: a second speaker at twice the distance to the wall.

## 7. Length of the time window

Cutting off reflections costs resolution in the bass. A window of T ms gives a resolution of about 1000 / T Hz and nothing useful below that frequency:

| Window after the direct sound | Usable from about |
|---|---|
| 2.6 ms | 400 Hz |
| 5 ms | 200 Hz |
| 10 ms | 100 Hz |
| 20 ms | 50 Hz |

In a club, reflections arrive after 3 to 10 ms. **You can measure a top without the room, but never a sub.**

## 8. Time domain or frequency domain?

Both views contain the same information [V03](sources.md#v03). Choose the one that shows the question better:

| Question | View |
|---|---|
| Which reflection, from which wall? | Impulse response |
| Delay between two speakers of the same kind, delay lines | Impulse response |
| Sub to top | Phase, or band-limited impulse response |
| EQ | Magnitude, with coherence |
| Ringing, room modes | Waterfall, spectrogram, burst decay |
