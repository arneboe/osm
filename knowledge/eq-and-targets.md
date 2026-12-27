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
