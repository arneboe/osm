# Aligning sub and top

**Read this when** you set delay and polarity between sub and top. This is the topic with the most myths.

## 1. What it is about

In the range where both are about equally loud, both should arrive with the same phase. Then they add up, otherwise there is a hole, usually between 70 and 150 Hz, where the kick drum lives.

**How important is it?** Put it in proportion:
- With wrong polarity: deep cancellation at the crossover instead of an addition, clearly audible.
- Within 60°: at most 1.2 dB missing. Nobody hears that.
- Half a cycle off with inverted polarity: 1.6 dB of ripple, barely audible. See the table below.
- In one theater, somebody deliberately inverted a perfect alignment to test the worst case. It was audible, but "not a showstopper". Even tone in the voice range is more important [W09](sources.md#w09).

So: do it properly once, then leave it alone.

### Terms
- **Polarity is a result, not a rule.** The same sub can need normal polarity with one top and inverted with another. Tops of two models may match in the highs and still differ around 100 Hz. Changing the top means aligning again [K02](sources.md#k02).
- **Range that matters:** where the levels of sub and top are within 10 dB. With a 24 dB crossover at 100 Hz that is 75 to 133 Hz, not quite an octave (**Physics**).
- **Relative** alignment: compensates for boxes, filters and latency. Always the same for one combination.
- **Absolute** alignment: compensates for the distances in this room.

## 2. Before you start

- [ ] EQ of both finished, crossover filters set. Every later filter near the crossover turns the phase again
- [ ] **Level of the sub as it will be used.** 10 dB more sub shifts the crossover from 92 to 150 Hz in one example [W09](sources.md#w09)
- [ ] Same signal in both, one side only
- [ ] Polarity of the individual speakers correct
- [ ] Reference by cable. **The delay in the analyzer is set once and not touched again.** This is the most frequent mistake: if the analyzer finds a new delay for the sub, the time difference you are looking for is gone [N01](sources.md#n01) [V01](sources.md#v01)

## 3. Which method?

| Situation | Method |
|---|---|
| Manufacturer has a preset for exactly this combination | [1: preset + distance](#method-1-factory-preset--distance) |
| Sub and top can be put side by side, outdoors or in a large room | **[2: relative/absolute](#method-2-relativeabsolute)** |
| Everything is installed | **[3: measuring at several places](#method-3-in-the-room-at-several-places)** |
| Installed, but there is a second identical top | [4: top on the sub](#method-4-a-top-on-the-sub-as-a-stand-in) |
| No measuring system | [5: sine and cancellation](#method-5-by-ear-with-sine-and-cancellation) |

---

### Method 1: factory preset + distance

**Idea:** the manufacturer has done the relative part. Only the distances are missing.

**Steps**
1. Load the matching presets for sub **and** top, set the delay from the table.
2. Measure the distance of both to the reference position with a laser.
3. Delay the nearer one: difference / 343.
4. Check with one measurement.

**Pros:** fast, reliable, also in rooms where you can't measure the sub cleanly. **Cons:** only for the listed combinations and settings. Cardioid presets change the delay by several ms [M04](sources.md#m04). Any own filter makes the table invalid.

---

### Method 2: relative/absolute

The most recommended method. Described by van Veen, and in similar form by at least nine manufacturers [V01](sources.md#v01) [G01](sources.md#g01) [N08](sources.md#n08).

**Idea:** do the difficult part where it is clean, and in the room only compensate for distances.

**Part 1, relative (once, at home or outdoors)**
1. Sub and top next to each other, **fronts in one plane**, away from walls.
2. Mic **on the floor**, equally far from both, 1 to 2 m.
3. Measure the top, set the analyzer delay once. Store.
4. Measure the sub, **without** changing the analyzer delay. Store.
5. Match levels as in later use.
6. Compare the phase curves in the range within 10 dB:
   - **Compare the slopes first.** The steeper one arrives later. Delay the other one until the slopes are equal.
   - Then the position: about 180° apart → invert polarity.
   - What remains: Δt = Δφ / (360 · f).
7. Goal: over the whole range within 60°, better 30°.
8. Write down delay and polarity. They belong to this combination **with these filters**.

**Part 2, absolute (each venue)**
1. Choose a reference position, half to full depth of the audience.
2. Measure distances from there to sub and top with a laser, add difference / 343 for the nearer one.
3. Check with one measurement on the floor.

**Pros:** clean data, repeatable, quick on site, works even if the room makes sub measurements useless.
**Cons:** needs space and quiet once. New filters mean repeating part 1. Outdoors or a large room necessary: walls within a few meters disturb exactly this range.

---

### Method 3: in the room, at several places

If nothing can be moved. This is the normal case in an installed club.

**Steps**
1. Choose 5 to 8 places on the dance floor, mic **on the floor** if possible. Not exactly in the middle between left and right subs, not at walls.
2. At each place: top alone, sub alone, both together, without touching the analyzer delay.
3. Discard places where sub or top has a deep dip in the crossover range, or where the phase jumps. That is a reflection, **don't align to it** [N03](sources.md#n03).
4. For each remaining place calculate the sum for different delays and both polarities.
5. Choose the setting whose **worst place is best**, over the whole range.
6. If several settings are about equally good, take the one with the more similar slopes and the smaller delay ([section 4](#4-the-trap-a-whole-cycle-off)).
7. Set it, measure all together at two places: does the sum match the calculation?

Some analyzers automate step 4: they try -25 to +25 ms and offer "most energy" or "flattest curve". Most energy is the better goal here [O09](sources.md#o09).

**Pros:** contains everything that is really there. **Cons:** a room can prevent a clear result. Then use method 1 or 2 for the relative part, or the data of the manufacturer, and treat the measurement as a check [N12](sources.md#n12).

---

### Method 4: a top on the sub as a stand-in

**Idea:** the low frequencies of a sub have no sharp edge in the impulse response. A full-range top placed **on the sub** has one. It shows when sound from this place arrives [M03](sources.md#m03).

1. The relative delay sub to top is known (method 1 or 2).
2. Put a top on the sub, fronts in one plane.
3. Measure the arrival of this top and of the real one with the delay finder.
4. The difference is the absolute part. Add both.

**Pros:** exact, no estimating of distances, works in reverberant rooms. **Cons:** needs a third identical top, and the relative part must be known.

---

### Method 5: by ear with sine and cancellation

**Steps**
1. Find the crossover frequency: the sine frequency where sub and top are equally loud alone.
2. Invert the top. Both on, same level.
3. Increase the delay of the one that arrives first, until it is **quietest**. The minimum is much sharper than the maximum.
4. Turn the polarity back.
5. **Is the value plausible?** Compare with distance plus 0 to 5 ms for filters and box. If not, go one cycle back or forward (10 ms at 100 Hz).
6. Check with sine tones a third of an octave above and below, or a slow sweep of 60 to 140 Hz: no hole anywhere.
7. Listen to short bursts or a dry kick, compare the two most plausible values.

**Pros:** nothing but a tone generator needed. **Cons:** finds many solutions, only one is right.

How badly this can go: in one experiment, the search for the maximum gave 13 ms and the search for the minimum 3 ms, on the sub. The measured answer was 11.3 ms on the **top**, with inverted polarity [N11](sources.md#n11) (**Measured**). By ear you can't tell which one has to be delayed.

---

### Quick check by ear, without sine tones

From [K02](sources.md#k02), when only the polarity is in question: raise a narrow EQ band at the crossover on **both** (about 90 to 120 Hz, +6 dB, quiet), play music with a kick, flip the polarity of the sub back and forth. Keep the louder one, take the filter off. It says nothing about the delay.

---

### Methods that don't work on their own

| Method | Why not |
|---|---|
| **Tape measure only** | Ignores filters, boxes and latency. Gives something useful in about 2 of 3 cases, because 240° of 360° add up, and cancels in the third [Y08](sources.md#y08) [N02](sources.md#n02) |
| **Peak of the impulse response** | The peak shows the highs. For a sub it is broad, flat, and shifted by the filters [B02](sources.md#b02) [B03](sources.md#b03). Fine between similar speakers |
| **Automatic delay finder on the sub** | Same reason. Locks to the wrong peak or a reflection [M03](sources.md#m03) |
| **Horn length as the delay** | A folded horn is not a pure delay. Good for the first guess only [A06](sources.md#a06) [A10](sources.md#a10) |
| **One place only** | Right there and nowhere else |
| **Average of the magnitude only** | "Looks full" can also be one cycle off |

A collection of 13 failed attempts: [N02](sources.md#n02).

## 4. The trap: a whole cycle off

At one frequency, 0, 1 or 2 cycles of delay look the same. In the neighborhood they don't. **Physics**, 24 dB Linkwitz-Riley at 100 Hz, largest dip between 50 and 200 Hz:

| Error | Polarity | Dip | Audible? |
|---|---|---|---|
| 0 | normal | 0 dB | |
| ½ cycle (5 ms) | inverted | -1.6 dB | Barely |
| 1 cycle (10 ms) | normal | -3.9 dB | With some music |
| 1½ cycles (15 ms) | inverted | -6.0 dB | Yes |
| 2 cycles (20 ms) | normal | -7.8 dB | Yes, the kick falls apart |

- A sine at 100 Hz sounds perfect in **all** of these cases. A sweep from 60 to 140 Hz reveals it [Y01](sources.md#y01).
- How to recognize it: phase curves cross at the crossover but have **different slopes** [W09](sources.md#w09).
- **Of two solutions prefer the one with equal slopes**, even if it needs more delay or inverted polarity.

## 5. At which place should it be right?

Sub on the floor and top above: the difference in distance changes from front to back. Perfect everywhere is impossible.

**Practice** [V02](sources.md#v02) [V08](sources.md#v08) [W09](sources.md#w09):
- Align at **half to full depth**. Close to the front the difference changes quickly, at the back it hardly does.
- Look at the frequency **1/3 octave above the crossover**: that is where it falls apart first.
- Limit: the difference to the reference place should stay within 120° in the area. At 100 Hz these are 3.3 ms, or 1.1 m of change in the path difference.
- In the back, everybody hears the same. Moving the place forward helps more people, but the back loses: at 90° error, 3 dB.

**Example for a sub on the floor and a hanging top** (**Physics**, 100 Hz): time difference 0 ms: +6 dB. 5 ms: cancellation. 10 ms: +6 dB again, but one cycle off. In a large hall, all three exist at the same moment at different seats. So decide **for whom** it should be right before you measure [K02](sources.md#k02).

**What reduces the problem:** sub and top at the same place, a lower crossover frequency, tops not higher than necessary.

**In a club** with 6 to 10 m of depth and tops at 2 m, the difference changes by less than 1 m from 3 m on. One setting is enough for the whole floor (**Inference**, check it with the front and the back position).

**A wide overlap** (both playing 60 to 120 Hz) gives headroom, but only if sub and top are close to each other. The further apart, the shorter the overlap has to be [K01](sources.md#k01).

## 6. Who gets the delay?

- The one that arrives **first**. Often this is the top, because the sub is late due to its filters, even when it stands next to it.
- A negative value for the sub means: delay the top.
- If the top gets a delay, **everything aligned to the top** (fills, second pair, monitor) moves with it.

## 7. When it doesn't work

| What you see | Cause | What to do |
|---|---|---|
| Slope of the sub differs mainly **below** the crossover | High pass on the sub only | Usually acceptable. Otherwise the same high pass on the top ([crossovers.md](crossovers.md#the-high-pass-turns-the-phase-of-the-sub-only)) |
| Slopes never match | Different filter orders or very different boxes | Change filter type or slope ([crossovers.md](crossovers.md)), all-pass |
| Good at one place, bad at the next | Reflection, or subs left and right | More places, method 2 |
| Sum quieter than expected although the phases match | One is much louder, or you measured both together with another speaker on | Check levels and mutes |
| Phase of the sub is chaos | Room | Closer, on the floor, or method 1 or 2 |
| Everything right, but thin at 120 to 200 Hz | Hole between low pass and high pass | Crossover, not delay |
| Everything right, but a hump at the crossover | Normal: overlapping ranges give +6 dB | EQ on **both** outputs equally, then check the phase again [W09](sources.md#w09) |

**All-pass filter:** turns the phase without changing the level. A second-order all-pass can match slopes that delay cannot. Take it when the difference has a clear step in it. Every all-pass adds delay in the bass, so only if the gain is measurable. Hint for the order from the difference in phase at the crossover: 45° per order for a crossover filter, 90° per order for an all-pass [N01](sources.md#n01).

## 8. Final check

1. **Sum against single:** in the whole range at least as loud as the louder one alone.
2. **Polarity test:** invert the sub. There must now be a deep hole at the crossover. If hardly anything changes, it wasn't aligned.
3. **Expected = measured** at a place that wasn't used.
4. Listen to music with kick and bass, walk from front to back.
5. Turn the polarity back. Store.

How to do this with the tools here: [our-tools.md](our-tools.md#sub-and-top).
