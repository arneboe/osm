# Crossovers and filters

**Read this when** you choose or change frequency, type or slope.

> High passes protect speakers. Before you lower one or make it flatter: datasheet or Arne. OSM asks in a popup if the limit is unknown.

## 1. Two crossovers: electrical and acoustic

- **Electrical:** what is set in the DSP.
- **Acoustic:** what comes out, filter **times** speaker. Only this one counts.

The speaker itself is already a filter. A closed top that falls below 90 Hz with 12 dB/oct, plus a 12 dB/oct high pass at the same place, makes an acoustic 24 dB/oct.

So the settings on both sides **don't have to be equal.** Often a gap between the electrical frequencies is right: in one example 88 Hz for the sub and 180 Hz for the top gave an acoustic crossover at 124 Hz [G05](sources.md#g05). Typical gap: 20 to 40 Hz or more.

**Crossover frequency = the frequency at which both are equally loud,** measured. Turning up the sub moves it upwards.

## 2. Procedure

1. Get manufacturer's settings. If there are any, use them and stop here.
2. High pass of each speaker for protection.
3. Measure both without crossover, or with a harmless one, at the same place.
4. Choose the acoustic target (usually LR24) and frequency.
5. Set the filters so that **filter + speaker** meets the target. `dsp_curve` calculates the filter.
6. Set levels, then align ([sub-top-alignment.md](sub-top-alignment.md)).
7. Check the sum and the maximum level: does one of them have to do too much?

## 3. Which frequency between sub and top?

| Frequency | Pros | Cons |
|---|---|---|
| **70 to 90 Hz** | Sub can't be located, less trouble from distance and several subs, tight mids | The top must be able to do it: more excursion, less maximum level |
| **90 to 120 Hz** | Usual compromise, relieves 10" and 12" tops | Alignment more critical |
| **120 to 150 Hz** | Small tops get much louder, more "kick" from large cones | Sub can be located, uneven horizontally, voice range suffers. Sub must be able to do it cleanly |

- For a club with capable tops, low. With 8" and 10" tops at high level, higher.
- Fewer Hz also mean more tolerance: at 80 Hz 71 cm are allowed for 60°, at 120 Hz only 48 cm.

## 4. Which slope?

| Slope | Pros | Cons |
|---|---|---|
| **12 dB/oct** | Little phase rotation, soft transition | Wide overlap (1.7 octaves within 10 dB), more interaction, less protection |
| **24 dB/oct** | Standard, overlap 0.8 octaves, good protection | Turns the phase of the sum by a full cycle over the whole range |
| **48 dB/oct** | Overlap only 0.4 octaves, alignment simple | Audible ringing in the bass, much group delay [G08](sources.md#g08). The 4x4 Mini can't do it anyway |

Same slope acoustically on both sides makes the phase slopes more similar and the alignment easier.

## 5. Which type?

| Type | At the crossover frequency | Sum with equal types | Polarity |
|---|---|---|---|
| **Linkwitz-Riley 24** | -6 dB | Flat, in phase | normal |
| **Linkwitz-Riley 12** | -6 dB | Flat | **invert one** |
| **Butterworth 18** | -3 dB | Flat, 90° apart | Both work, with different radiation direction |
| **Butterworth 24** | -3 dB | +3 dB at the crossover | normal |
| **Butterworth 12** | -3 dB | +3 dB with inverted polarity | invert one |
| **Bessel** | varies | Not flat without correction | varies, measure |

**Valid only for ideal speakers at the same place.** "Take Linkwitz-Riley, then it fits" is wrong as a general recommendation: the **acoustic** result should be Linkwitz-Riley, the electrical filter is only the way there [N14](sources.md#n14).

**Overlap or gap?** [V01](sources.md#v01)
- -6 dB each (unity): sum flat, less stress for both.
- -3 dB or more overlap: sum has a hump, more level in the middle. The hump can be taken down with EQ and gives headroom.
- Gap: hole, but used deliberately to compensate for a hump of the room.

## 6. High pass for subs

- **Bass reflex:** below the tuning frequency, the cone is without load and the excursion rises quickly. High pass at the tuning frequency or at most 5 Hz below, at least 18, better 24 dB/oct [G05](sources.md#g05).
- **Closed box:** needs less, but below 30 Hz it only costs power.
- **Horns:** at or slightly below the lower limit frequency. The excursion below is enormous.
- For protection the high pass is as important as the limiter [L03](sources.md#l03). A limiter doesn't know about excursion.

### Price of the high pass
Delay in the bass: a 24 dB/oct high pass at 40 Hz delays 100 Hz by about 2 ms, the box contributes about 2 more [G08](sources.md#g08). This is part of the relative alignment. After every change: align again.

The phase of a high pass runs ahead ("rises"). This doesn't mean that the sound comes earlier. It only applies to continuous tones, the start of a sound still comes later [Y05](sources.md#y05).

## 7. All-pass filters

Turn the phase, keep the level. For different slopes between sub and top or woofer and tweeter.

- First order: 90° at its frequency, 180° in total. Second order: 180° and 360°, steepness by Q.
- **First use everything else:** delay, polarity, filter types.
- Check with the calculation (`dsp_curve`) and then with a measurement.

## 8. Woofer and tweeter

Same principles, but with centimeters instead of meters:

- 60° at 2 kHz are 0.08 ms or 3 cm. **The angle to the box decides.** Correct on axis may be cancelled for a listener below.
- **Check at listening height, at several distances and angles.** Our own example: flat on axis, 5 to 15 dB dip where people stand, because the woofer arrived 0.16 to 0.32 ms later there.
- Choose the delay so that the **worst place is best**. The tool `crossover` does exactly that (above 700 Hz).
- Protection of the tweeter: high pass never lower or flatter than the datasheet. Active tweeters without a capacitor get every pop and any DC. Never swap cables while the amp is on.
