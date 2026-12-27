# Measuring: good data first

**Read this when** you are about to place a mic, or doubt a curve.

The software is the easy part. Bad data, and good data read the wrong way, are the most common mistakes [B13](sources.md#b13).

## 1. Checklist before the first measurement

1. **Reference by cable** from the same signal the DSP gets, into the second input of the interface.
2. Mic and reference not swapped, neither one clipping, phantom power on.
3. DSP settings saved. Limiters not working at the measuring level.
4. Mute each output once: does the right speaker go quiet, and only that one?
5. **Noise floor:** measure with the generator off.
6. Delay found, and it fits the distance: 2.9 ms per meter plus the latency of the converters and the DSP. If the tape says 7 m and the software says 128 ms, stop and look for the reason [W09](sources.md#w09).
7. Measure twice without touching anything: within 0.5 dB.
8. 3 dB more from the generator gives 3 dB more at the mic. If less: a limiter or power compression.

## 2. Is it good data?

| Sign | Meaning | What to do |
|---|---|---|
| Coherence high, second run identical | Good | Use it |
| Coherence low **and steady** at one frequency | Cancellation: direct sound and reflection fight | Move the mic. Don't EQ [B04](sources.md#b04) |
| Coherence low **and jumping** | Noise, people, wind | Louder, longer, or wait |
| Low towards the highs only | Wrong delay in the analyzer, or mic far off axis | Set the delay again |
| Louder signal improves coherence | It was noise | Stay louder |
| Louder signal changes nothing | It is reverberation | Closer, or more positions [M01](sources.md#m01) |

**OSM shows |γ|, most books use γ².** Convert before you use a number from a source:

| Signal to noise | γ² (books, Smaart) | OSM |
|---|---|---|
| 0 dB | 0.50 | 0.71 |
| 6 dB | 0.80 | 0.89 |
| 10 dB | 0.91 | 0.95 |
| 15 dB | 0.97 | 0.98 |
| 20 dB | 0.99 | 0.995 |

- **For EQ:** 15 dB of signal to noise, so OSM ≥ 0.98. Below 10 dB (0.95) the band is not used.
- **For the phase between sub and top:** 0.97 or more in OSM, the 95 % of the literature [V01](sources.md#v01).
- With long windows OSM's coherence reads high even for unrelated noise (plan, section 8). A good value alone proves little in the bass. Also compare with the noise floor and a second run.

**More level or more time?** (Measured) Sweeps around the lower limit of a system: repeating them 4 times indoors is enough, 8 times outdoors. Longer sweeps bring little. The largest errors shrink by about 2 dB per doubling. More level helps until the limiter comes [P02](sources.md#p02).

**Noise only adds in OSM.** OSM averages magnitudes, so noise makes dips look shallower and quiet ranges louder. Averaging in the complex plane (vector averaging) would reject it [V05](sources.md#v05).

## 3. Averaging over time

| Type | Good | Bad |
|---|---|---|
| Magnitudes (RMS, "polar") | Stable, close to what we hear as tone, tolerates wind | Contains reverberation and noise |
| Complex (vector) | Rejects noise and late sound, shows direct sound | Falls apart with wind or a wrong delay, looks too dull in the highs |

Rule: tone with the first, direct sound and speech intelligibility with the second [M01](sources.md#m01). OSM uses the first.

## 4. Where does the mic go?

First ask: **which question should this measurement answer?** [W09](sources.md#w09)

| Question | Position |
|---|---|
| What does the speaker itself do? | On axis, 1 to 3 m (beyond 3 times the size of the box), reflections cut off by a window |
| Woofer to tweeter | Listening height at listening distance, several heights and angles |
| Sub to top, preparing outdoors | On the floor, equally far from both, 1 to 2 m |
| Sub to top in the room | On the floor, half to full depth of the audience, several places |
| Two speakers next to each other | Where both are equally loud ("the seam") |
| Tone in the audience | Head height, 8 spread positions |
| Coverage | On axis, at the edge, front and back |
| Sub alone, level and tuning of the box | Near field, about 1 cm in front of cone and port |

### Ground plane (mic on the floor)
- **Idea:** on the floor there is no path difference between direct sound and floor reflection. The first dip is gone.
- **Pros:** clean phase in the crossover range of the sub, repeatable, no stand.
- **Cons:** 6 dB too loud, not the tone at ear height, highs unreliable, useless on carpet between seats or with a table in the way.
- **Use it for** time between sub and top. **Don't use it for** EQ of mids and highs [W09](sources.md#w09).
- A thin hard plate or a magazine under the mic gives a defined surface on carpet or grass.

### Head height
- **Pros:** what people hear.
- **Cons:** the floor reflection makes a dip, usually between 100 and 300 Hz. With the speaker 2 m high and the mic at 1.7 m, 6 m away, it is at 165 Hz.
- The dip moves with position. Average it away over several positions, never fill it with EQ [O04](sources.md#o04).
- Height: **standing head height for a dance floor** [N22](sources.md#n22). Write it down: near the crossover of a two-way speaker, some centimeters already matter.

### High mic
- **Idea:** the mic above the heads, about 2.7 m high, so that the floor reflection arrives 12 ms later and can be cut off [O02](sources.md#o02).
- **Pros:** direct sound down to about 100 Hz in a room.
- **Cons:** only if the ceiling is far enough away. Right for the speaker, wrong for the crossover at ear height.

### Near field as a reference
Measure the speaker once from close by and compare the far measurements with it. What only appears far away comes from the room or from another speaker [N25](sources.md#n25).

## 5. How many positions?

**For EQ of an area: 8, spread over depth and width.** (Measured) L-Acoustics simulated floor, wall and ceiling reflections in two rooms, one of them 15 x 20 m, and compared 4, 6, 8 and 12 positions in three layouts [P01](sources.md#p01):

- 8 positions are about as safe as 12. 1 or 2 are a gamble.
- **Zigzag ("zebra") over depth and width** was best. A single line was worse.
- Use the middle half of the depth (from 1/4 to 3/4). Too much of the front or back wall otherwise.
- **3 m away from walls** where possible.
- Not all positions at the same distance from a side wall. The reflection then looks "stable" and is mistaken for a fault of the speaker.

In a small club, 3 m from the walls may leave almost nothing. Then keep at least 1.5 m and vary the distance (Inference).

| Purpose | Positions |
|---|---|
| Quick check of a one-off setup | 3: front, middle, back [W05](sources.md#w05) |
| EQ of the dance floor | 5 to 8 per side |
| Sub to top | 3 to 5, 8 if the decision is not clear [N12](sources.md#n12) |
| Verifying | 1 old and 1 new position |

**When to stop:** when another position barely changes the average.

## 6. Averaging positions

1. Measure left and right **separately**. Together they make a comb that moves with every step.
2. Match the levels in the midrange first. Otherwise the front position counts most.
3. Average, and look at the **spread** next to the average. It decides about EQ ([eq-and-targets.md](eq-and-targets.md)).
4. A plain average in dB gives deep dips too much weight. An energy average is more robust. Weighting by coherence is better still [M01](sources.md#m01). The tool `positions` uses energy.

## 7. Resolution and smoothing

- **1/24 or 1/48 octave for looking,** so that combs and coherence dips are visible. With 1/3 octave a comb looks like a soft slope that seems to need EQ [O08](sources.md#o08) [W09](sources.md#w09).
- **1/6 to 1/3 octave for deciding about tone,** because this is about how the ear groups.
- Switch between both. Never decide from a heavily smoothed curve alone.
- Then zoom out: a deviation you can't see in the full view is rarely audible [W09](sources.md#w09).

## 8. The mic

- Two decent measurement mics differ by about 1 dB, two places one meter apart by 10 dB. **The position matters far more than the calibration file** [W09](sources.md#w09).
- The file still helps in the top octave. Use the version for the angle you measure with (0° pointing at the speaker, 90° pointing at the ceiling).
- One mic is enough. Several save walking, not errors [O09](sources.md#o09).
- Sound level needs a calibrator. Cheap meters in one test differed by up to 7 dB [W09](sources.md#w09).
- Test after a fall: hold two mics tip to tip in the same sound and compare.
- A USB mic has no common clock with the output. Fine for tone, not for delay and phase [G07](sources.md#g07).
- Beyond about 60 m, and outdoors in wind even closer, highs vary by several dB from one measurement to the next [P03](sources.md#p03) [N23](sources.md#n23). Irrelevant in a club.

## 9. Test signals

| Signal | Pros | Cons |
|---|---|---|
| Pink noise | Continuous live view, works in OSM | High crest factor (about 12 dB), annoying, needs time in the bass |
| Sweep | Best signal to noise for the same peak, shows distortion | One moving source disturbs it, no live view |
| Music | Nobody complains, works during the show | Only where the music has energy. Mixed with noise it fills the gaps |
| Sine | Finds rattling, hum and polarity errors | One frequency only. **Highest thermal load, especially for tweeters** |
| Short bursts (wavelets, kick) | Reveal timing errors by ear | No complete curve |
