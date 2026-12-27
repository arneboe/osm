# EQ and target curves

**Read this when** you want to set a filter, or decide how much bass there should be.

## 1. Three different jobs

They all look like "a filter", but have different rules [O02](sources.md#o02):

| Job | Question | Data | Where in the DSP |
|---|---|---|---|
| **Speaker EQ** | What does the speaker itself do wrong? | Direct sound, near, reflections cut off | Output of this speaker |
| **Area EQ** | What does the system do wrong **everywhere** in the room? | Average and spread of 5 to 8 positions | Same on all outputs concerned |
| **Tone** | How should it sound? | Ears, taste, style of music | Same on all outputs, or on the DJ mixer |

Never do two jobs with one filter. Later nobody knows why it is there.

## 2. What EQ can and can't do

**Can**
- Peaks and dips of the speaker that are the same in all directions
- Bass boost from nearby walls and coupling of subs
- Loss of highs over distance, if this speaker only covers the distant area
- Room modes that ring **at most positions** (lower only)
- Tone

**Can't**
- **Dips from cancellation.** The filter raises direct sound and reflection alike, the dip stays. Only the amplifier has to work: +6 dB means four times the power
- Combs
- Reverberation
- Differences between places. EQ changes all of them by the same amount
- Different tone on and off axis. If it is right in front, it is wrong at the side, or the other way round

### How to tell a speaker fault from a room fault

| Test | Speaker | Room |
|---|---|---|
| Move the mic 1 m | Stays | Moves or disappears [O08](sources.md#o08) |
| Measure close by | Visible | Gone |
| Coherence | High | Dip at the same frequency |
| Window shortened | Stays | Disappears |
| Second identical speaker | Same | Different |

## 3. The decision

1. Is it there **at most positions?** No → leave it.
2. Is the signal to noise ratio at least 15 dB? No → measure again.
3. Is it at least about 1/3 octave wide and 2 dB high? No → probably inaudible.
4. Peak or dip? Peak → lower it. Dip → find out why first.
5. How much? With the rule from the [plan](../claude-handover/PLAN.md):

   `correction = -mean · mean² / (mean² + spread²)`

| Mean deviation | Spread between positions | Correction |
|---|---|---|
| +4 dB | 1 dB | -3.8 dB |
| +4 dB | 4 dB | -2.0 dB |
| +4 dB | 8 dB | -0.8 dB |

6. Then **measure again and compare the change with the calculated filter.**

### Rules of thumb
- **1 to 4 filters** per speaker or zone. More: look for another cause [B13](sources.md#b13) [N07](sources.md#n07) [W09](sources.md#w09).
- Broad rather than narrow, usually Q below 3. Narrow (Q 5 to 15) only for modes below 150 Hz that are present at most positions.
- Prefer lowering. A broad, moderate boost is fine if it belongs to the speaker and there is headroom. Boosts belong in the limiter calculation.
- Above 10 kHz only by ear. Position and angle change it by several dB.
- **Reflections of the floor:** 100 to 300 Hz, different at each position. Leave them alone.
- Take off all EQ once and listen: is the version with EQ really better? Compare at **equal loudness**, otherwise the louder one wins.

- **One filter first.** The second only when the first one clearly can't do it alone [K01](sources.md#k01).
- Center and width must fit. Otherwise a rest of the peak remains, with a new dip next to it [K02](sources.md#k02). Therefore calculate with `dsp_curve`.
- **Highs hidden by too many low mids?** Take away 200 to 400 Hz instead of raising the highs. It sounds clearer, costs no headroom, and spares the tweeter [K01](sources.md#k01).
- **The same EQ left and right.** Two different curves that measure equally well can sound worse, because the phase differs between the sides and voices no longer stand still in the middle [K03](sources.md#k03). If the sides really differ, first look for the reason. Exception: a wall on one side only.
- Narrow and deep filters against room problems are fragile: the frequency moves with the temperature, the filter doesn't [K03](sources.md#k03).

### Parametric or graphic?
Parametric, always. A graphic EQ has fixed frequencies and widths, and neighboring faders add up: three neighboring third-octave bands at -6 dB give about **-8.5 dB** with narrow filters, -12 dB with wide ones (**Physics**). The fader picture shows a curve that does not exist [B12](sources.md#b12) [B13](sources.md#b13) [G02](sources.md#g02).

### Automatic EQ
Assumes that EQ is the right answer. Usually it is something else: placement, a cable, timing [O07](sources.md#o07). It also corrects cancellations. Usable as a suggestion, if a person or the rule above filters it.

## 4. EQ and alignment

- Every filter also turns the phase, up to about one octave next to it.
- **The same filter on sub and top** changes nothing in the alignment. The 4x4 Mini has no input EQ: put identical bands on all outputs concerned.
- A filter only on the sub or only on the top near the crossover: check the alignment again.

## 5. Bass: shelf or gain?

Two ways to get more bass, with different results [G05](sources.md#g05) [V06](sources.md#v06):

| | Raise the gain of the subs | Low shelf over sub and top |
|---|---|---|
| Effect | Everything the sub plays gets louder, up to and beyond the crossover | Only below the shelf frequency |
| Crossover | Moves up, alignment gets wrong | Stays |
| Sound | Quickly boomy at 100 to 200 Hz | Deeper, cleaner |
| Good for | Finding the balance before the alignment | Tone afterwards |

**Recommendation:** first make sub and top meet at equal level and align them. Then set the amount of bass with a low shelf at 80 to 100 Hz, Q 0.7, identical on both. That costs one band per output.

It also changes nothing about the power needed: +6 dB is four times the power at the subs, whichever way.

## 6. Target curves

### What should be equal is the tilt
McCarthy separates three differences between places [K01](sources.md#k01): **level**, **tilt** (balance of bass to highs) and **ripple** (combs). For the ear, equal tilt matters most. A falling curve is normal further away, because air takes highs and room and speakers add bass. The ear even reads the distance from it. So:

- Don't pull the back row flat. Make the **change from front to back** small and smooth.
- **EQ can change the tilt, but not the difference between two places** with the same speaker. Only angle, height and additional speakers do that.
- The highs that are missing far away because of the air: raising them for everybody sounds harsh in front [K03](sources.md#k03).

### Why isn't it simply flat?
A flat system plays the music the way it was mixed. That is the technical ideal, and for speech it is right. But:
- In a room, reverberation adds more bass than highs. A speaker that is flat close by measures as a falling curve further away. **That is normal and not a fault** [G02](sources.md#g02).
- At high volume with a crowd, people expect more bass than at home.
- Whoever tries to make the curve in the room flat up to 16 kHz gets a harsh sound.

### What the sources aim for

| Source | Target |
|---|---|
| Several experienced engineers in a round table [P04](sources.md#p04) | Flat, bass added in the mix |
| Rock, one of them [P04](sources.md#p04) | +4 to 6 dB below 50 to 70 Hz |
| Yakabuski, earlier [E01](sources.md#e01) | Flat from 200 Hz to 20 kHz, +12 dB at 60 Hz |
| Yakabuski, later [P05](sources.md#p05) | Only a few dB, the rest from the mixing desk |
| Lawrence [E01](sources.md#e01) | Mostly a question of convenience: the bass has to come from somewhere, desk or system |
| Presets of many line arrays [P05](sources.md#p05) | Even from 200 Hz up, clearly rising below |

| Mogale, measured in several dance clubs that people liked [K05](sources.md#k05) | Below 100 Hz about +10 dB, falling to 200 Hz, dip at 2 to 4 kHz, rising from 8 kHz |
| Mogale, dip for loud systems [K05](sources.md#k05) | At 2.6 kHz, Q 4: -4 dB for 100 to 110 dB, -5 up to 120, -6 up to 130. Below 100 dB not needed |

**About the dip at 2 to 4 kHz:** it is often explained with the ear, which gets more sensitive there when it is loud. The standard curves (ISO 226) don't show that: between 80 and 90 dB, the sensitivity at 2.5 to 3 kHz changes by only 0.3 dB relative to 1 kHz (**Physics**). More likely reasons are distortion of horns, ears that tire, and recordings that are already loud there. The dip can still be right, but **decide by ear at show level**, 1 to 2 dB at first.

**About more bass when it is loud:** by the same standard the ear needs **less** boost at high level. From 80 to 90 dB, 31.5 Hz gains about 4.7 dB against 1 kHz, 50 Hz about 4 dB. So the club boost is taste, body feeling and masking by the crowd, not a correction of hearing. Turning down in the early evening makes the bass thinner, though: that is where a bit more shelf is justified.

**What this means for a club (Inference):** the engineers who want a flat system have a mixing desk to add the bass. In a club nobody mixes; finished tracks are played. So the additional bass has to be in the system. But dance music already contains a lot of bass, so less is needed than with a band.

### Starting value for our club
**Inference** from the table above. Measured as an average over the dance floor, 1/6 to 1/3 octave:

| Range | Target |
|---|---|
| 35 to 80 Hz | +6 dB (range +4 to +10) |
| 80 to 200 Hz | Smooth transition, no hump |
| 200 Hz to 2 kHz | 0 dB |
| 2 to 4 kHz | 0 to -2 dB. Too much here is tiring when loud |
| 4 to 10 kHz | Falling smoothly, as the room does it, about -1 to -2 dB per octave |
| Above 10 kHz | As it comes |

This is a start for listening, **not a rule**. Then change the shelf in steps of 1 to 2 dB with known music.

### Pitfalls
- **A target curve is not the same for all speakers.** Two systems with an identical curve sound different, because directivity, distortion and timing are missing in the curve. One engineer keeps his own reference curve per model: tune by ear, save the measurement, use it next time as a start [N24](sources.md#n24).
- A curve that was right in another room with other window settings and smoothing is not comparable.
- "Same everywhere" is more important than "exactly on target".
- If one good track needs an EQ and another good one doesn't, it's the track. If all need it, the system is wrong [O02](sources.md#o02).

## 7. When it is finished

- The difference to the target is smooth, not necessarily zero.
- At a new position the improvement is also visible.
- Known music sounds right on **several** tracks.
- The filters can be explained one by one.
