# Several subs: arrangements

**Read this when** there are two or more subs. How to connect them to the tops: [sub-top-alignment.md](sub-top-alignment.md).

## Overview

| Arrangement | Subs | Amp channels | Directional | Suitable for a small club |
|---|---|---|---|---|
| [All in one block](#1-one-block-mono) | any | 1 | no | **Yes, the default** |
| [Left and right](#2-left-and-right) | 2+ | 1 or 2 | no | If there is no other place |
| [Line across the front](#3-line-across-the-front) | 4+ | 1 to 4 | sideways narrower | Rarely |
| [Cardioid: front and back](#4-cardioid-gradient) | 2+ | **2** | quiet behind | If the DJ or the neighbors are behind it |
| [End-fire](#5-end-fire) | 3+ | **one each** | long throw, narrow | No, too deep |

**Count the DSP outputs first.** Every directional arrangement needs an extra output with its own delay. Two active two-way tops already need all four outputs of the 4x4 Mini.

**What always applies**
- Same model, same box, same settings. Mixed sub types have different phase and partly cancel each other [A05](sources.md#a05).
- Test first that they all have the same polarity. Add them one after the other: each has to make it louder [W09](sources.md#w09).
- Doubling the number of equal subs in one block: +6 dB at the same voltage each. Half of this comes from the doubled power, half from coupling.

## 1. One block (mono)

**Idea:** all subs directly next to or on top of each other. As long as the distances are small against the wavelength, they work as one big sub.

**Pros:** maximum level, even everywhere, one delay, one arrival time. Bass is almost always mono in dance music anyway.
**Cons:** heavy point load, needs space in the middle. The distance to left and right tops is not equal.

**How close is close?** Two rules in the sources, both right for their purpose (**Physics**):

| Highest shared frequency | Solid coupling, up to 1/3 λ [R05](sources.md#r05) | Upper limit, up to 2/3 λ [N17](sources.md#n17) |
|---|---|---|
| 60 Hz | 1.9 m | 3.8 m |
| 80 Hz | 1.4 m | 2.9 m |
| 100 Hz | 1.1 m | 2.3 m |
| 120 Hz | 0.95 m | 1.9 m |

Measured from center to center. Up to the first value it adds up in all directions. Up to the second one, it gets quieter to the side but without strong side lobes. For a club choose the first.

**Side by side or on top of each other?** [K04](sources.md#k04) (simulated, double 18" boxes, free field)

- **A vertical stack** stays equally loud to all sides, also at 100 Hz. Good for a wide, shallow floor.
- **A row** gets narrower as soon as it is longer than about half a wavelength. Four boxes, 2.4 m wide: to the side 5 dB quieter at 50 Hz, 12 dB at 100 Hz. Six boxes, 3.7 m: 8 and 17 dB. Good for keeping the bass away from the bar at the side.
- **The tone changes with the angle:** at the side, the upper bass is missing first. With more than 4 or 5 boxes in a straight row, the top of the sub range gets too narrow [K01](sources.md#k01).

## 2. Left and right

**What happens:** loud in the middle (power alley), next to it a band where both arrive half a wavelength apart and cancel. The band is at a different place for each frequency.

First cancellation, angle from the middle line (**Physics**):

| Distance between the subs | 50 Hz | 80 Hz |
|---|---|---|
| 6 m | 35° | 21° |
| 8 m | 25° | 16° |
| 10 m | 20° | 12° |

**Pros:** often the only possible place, short distance to the tops, simple alignment.
**Cons:** the bass changes with every step sideways. No setting removes this.

**What doesn't help:**
- **Inverting one side:** only moves the cancellation, now it is in the middle [R05](sources.md#r05).
- **Turning one sub off:** widely recommended, but in a comparison of 6 rooms the variation from seat to seat was **smaller with both** in 5 of them [N18](sources.md#n18) (**Measured**). And 6 dB of level would be missing.

**What helps:**
- Move them together. The closer, the wider the loud area.
- A small delay between both turns the pattern to one side, if the audience is not in the middle.
- Rooms with strong reflections fill the cancellations partly.
- Measure for the alignment **not exactly in the middle**, but slightly off, where people are. One experienced engineer deliberately goes to the first dip, about 4 to 6 m off center in large venues, and aligns there. That makes the bad places better and the best ones a little worse [W09](sources.md#w09) (**Opinion**).

## 3. Line across the front

**Idea:** many subs in a row at equal distances. The longer the row, the narrower the bass gets sideways.

- At the frequency where the length is one wavelength, the coverage is about 72° [R05](sources.md#r05). At 5.7 m this is at 60 Hz.
- Distances as in the table in section 1, otherwise side lobes.
- **Too narrow?** Bend the row into an arc, physically or with delays that increase towards the outside [B06](sources.md#b06) [B12](sources.md#b12).

- **A physical arc beats a delay.** Delays towards the outside deliberately misalign neighboring boxes. This widens the top of the range more than the bottom. Outer boxes quieter only shortens the line [K01](sources.md#k01).
- **Too much delay makes a hole in the middle.** In simulated rows of 6 to 8 boxes it began at about 4 ms for the outermost [K04](sources.md#k04). Increase in small steps and measure the middle.

**Pros:** the most even bass from left to right [M03](sources.md#m03). **Cons:** many boxes and outputs. In a small club, walls make the calculated pattern meaningless.

## 4. Cardioid (gradient)

**Idea:** a second sub further back plays inverted and delayed. Behind the array both cancel, in front they largely add up.

### Setting it up with 2 subs
1. Subs in line, one behind the other, or stacked with one facing backwards. Distance d between the **acoustic centers**, about a quarter wavelength in the middle of the range: 1.0 to 1.3 m.
2. Rear sub: **invert polarity**, **delay = d / 343** (1.0 m: 2.9 ms).
3. Put the mic **behind** the array, on the axis, at the distance where it matters.
4. Rear sub alone and front sub alone: same level behind the array? Correct with the gain of the rear one.
5. Both on. Change the delay of the rear one until it is quietest over the whole sub range. Look at the range, not at one frequency.
6. Then measure in front, align to the tops **again**. A cardioid array has a different arrival time than a single sub, by several ms [M04](sources.md#m04).

Three boxes in one stack: the middle one or the lowest one faces backwards. Same procedure, the delay follows the detour around the box, for example 0.75 m: 2.2 ms [R02](sources.md#r02).

**Two forward, one backward in the middle** (sometimes called delta): the usual way with three boxes, because only a third of the power faces backwards. **Physics**, point sources, rear center 0.76 m behind the front ones, inverted, 2.5 ms:

| Frequency | In front, compared with 3 forward | Behind, compared with front |
|---|---|---|
| 30 Hz | -5.6 dB | -4 dB |
| 40 Hz | -4.1 dB | -5 dB |
| 50 Hz | -2.9 dB | -7 dB |
| 63 Hz | -1.6 dB | -8 dB |
| 80 Hz | -0.6 dB | -9 dB |
| 100 Hz | 0 dB | -9 dB |

A simulation with real boxes gives better values: only about 0.5 to 2 dB loss between 50 and 100 Hz [K04](sources.md#k04). In reality the front boxes themselves are quieter behind, so the single rear one cancels more. Three things follow: the rear center must really be further back, not flush with the others. The delays in books (2.2 to 3.5 ms) are valid for one box depth only. And the level of the rear one belongs to the mic behind the array.

### What to expect
**Physics**, d = 1.0 m, compared with **one** sub:

| Frequency | In front |
|---|---|
| 30 Hz | +0.4 dB |
| 40 Hz | +2.5 dB |
| 50 Hz | +4.0 dB |
| 63 Hz | +5.2 dB |
| 80 Hz | +6.0 dB |
| 100 Hz | +5.7 dB |

Two normal subs would give +6 dB everywhere. **At 30 Hz the second sub is practically wasted.** With d = 1.27 m it is +2.2 dB at 30 Hz, but only +3.3 dB at 100 Hz. Behind it, 15 to 20 dB less is realistic [B01](sources.md#b01) [R07](sources.md#r07).

**Pros**
- Quiet for the DJ and behind, less feedback at turntables, less reflection from the back wall.
- Works over a wide range, unlike end-fire.

**Cons**
- Less deep bass, exactly where club music needs it. If it feels weak, add a low shelf before the split, and keep the low pass steep [V06](sources.md#v06) [V07](sources.md#v07).
- Needs its own amp channel and output.
- **Needs air.** At least 0.5 to 0.6 m to walls and to the next stack [M03](sources.md#m03) [R07](sources.md#r07). In a niche or against the wall it does not work.
- In a small room the reflections fill the quiet area again.

**Use it when** the DJ or a neighbor is directly behind the subs, there is space and there is level to spare. **Don't use it when** the subs are at the wall or already at their limit.

**Conflicting advice:** one source starts with the rear sub 6 dB louder [R02](sources.md#r02), another warns against any level difference [R04](sources.md#r04). Both follow from what was measured: at the place behind the array both must be **equally loud**. Close to it, the nearer rear sub is louder by itself. Let the mic decide.

**Arrangement** (15 dB as the best value): back to back, then stacked, then side by side [R07](sources.md#r07). With factory presets for cardioid operation, use those.

## 5. End-fire

**Idea:** several subs in a row towards the audience, all facing forward, each delayed so that the sound adds up in front.

- Delay for each sub: distance to the rearmost / 343.
- With **2 subs** it only cancels behind at one frequency, 343 / (4·d). McCarthy calls it a "one-note wonder" and recommends the gradient with the same positions [O10](sources.md#o10).
- From 3 or 4 on good [R04](sources.md#r04). Needs several meters of depth.
- Variant "arc": front boxes on a quarter circle around the rear one, for example 1.91 m for 45 Hz with 5.8 ms. Closer together makes it narrower [O10](sources.md#o10).

**Pros:** full addition in front at all frequencies, tolerant in front. **Cons:** space, outputs, narrow. Practically never in a small club.

## 6. Which one for the club?

1. Is the place in the middle of the front free? **One block, directly at the wall.**
2. No: left and right, as close to each other as possible, each directly at the wall.
3. Is it too loud at the DJ and is there 0.6 m of air behind? Cardioid, with loss of deep bass.
4. Still uneven? Try another position before trying another arrangement.

Before buying or building anything: simulate it. Free tools: Subwoofer Array Designer [V10](sources.md#v10), manufacturers' software.
