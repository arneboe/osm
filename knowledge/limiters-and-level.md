# Limiters and sound level

**Read this when** you set a limiter, or ask how loud it can and may be.

> Claude may propose and set limiter values, but **OSM asks Arne in the popup every time**. Values here are calculation methods, not approvals.

## 1. How speakers die

| Cause | What happens | Protection |
|---|---|---|
| **Heat** | Too much average power for seconds to minutes, the voice coil burns | Slow limiter (RMS, thermal) |
| **Excursion** | Too deep and too loud, for a single cycle | **High pass**, and a fast limiter |
| **Peaks** | Transients beyond the maximum, tears diaphragms of tweeters | Fast limiter (peak) |
| **Clipping of the amp** | Average power rises, additional highs reach the tweeter | Limiter below the clipping point |

"The amp is weaker than the speaker, so nothing can happen" is wrong: a clipping 300 W amp can deliver up to about 600 W on average.

## 2. The calculation

| Step | Formula |
|---|---|
| Voltage at the speaker | V = √(P · Z) |
| Level at the speaker | dBu = 20 · log10(V / 0.775) |
| **Threshold in the DSP** | dBu at the speaker - gain of the amp in dB |
| Peak voltage of a sine | V · 1.414 |

**Example** (300 W continuous power, 8 Ω, amp with 32 dB gain):
√(300 · 8) = 49 V → +36.0 dBu → threshold **+4.0 dBu**.

| Power at 8 Ω | Voltage | dBu |
|---|---|---|
| 100 W | 28.3 V | +31.2 |
| 300 W | 49.0 V | +36.0 |
| 600 W | 69.3 V | +39.0 |

Note:
- **Which power?** The continuous one (AES, RMS, "continuous"). "Program" is usually twice, "peak" four times this value.
- Two speakers in parallel: half the impedance, **same voltage**. The threshold stays.
- The gain of the amp is only valid for **this position of its level control**. Mark it or lock it. Turning up the amp makes the limiter worthless [L05](sources.md#l05).
- Some amps have fixed sensitivity instead of fixed gain. Then: gain = 20 · log10(full output voltage / input voltage for it).
- Doubling the power is **+3 dB**. One of the documents says 6 dB in one place, a misprint [L01](sources.md#l01).

## 3. Times

| Range | Thermal: attack | Thermal: release | Peak: attack |
|---|---|---|---|
| Sub (from 40 Hz) | 2.5 s | 2 to 3 times the attack | about 25 ms |
| Low-mids (from 200 Hz) | 0.5 s | same | about 5 ms |
| Mids (from 800 Hz) | 0.13 s | same | about 1 ms |
| Highs (from 2 kHz) | 0.05 s | same | below 0.5 ms |

Thermal: attack ≈ 100 / frequency of the high pass [L01](sources.md#l01). Peak: attack ≈ one cycle of the lowest frequency, 1000 / f in ms; release 16 times this in the bass, 2 to 4 times in the highs [L05](sources.md#l05).

- **Attack shorter than one cycle:** distorts the bass, because the limiter follows the wave itself.
- **Release too short:** pumping and distortion. **Too long:** a single loud hit lowers the level for seconds.

## 4. Only one limiter per output

The 4x4 Mini has one per output: threshold -90 to +20 dBu, ratio, knee, attack 1 to 999 ms, release 10 to 3000 ms. The professional solution with separate RMS and peak limiters is not possible. So choose. With only one limiter, stay closer to the continuous power than to the peak power [L03](sources.md#l03).

Starting values (**Inference** from the sources above):

| Speaker | Recommendation | Why |
|---|---|---|
| **Sub** | Threshold at continuous power, attack 20 to 50 ms, release 300 to 1000 ms, plus steep high pass | Bass in dance music is almost a continuous tone: heat counts |
| **Woofer/mid** | Continuous power, attack 5 to 10 ms, release 100 to 300 ms | Compromise |
| **Tweeter** | **Lower:** at or below continuous power, attack 1 ms, release 50 to 100 ms | Dies fastest, 1 ms is the shortest possible |

- Highest ratio, so that it really limits. Knee small.
- **Not known:** whether the Mini detects peak or average. This changes the threshold by about 3 dB for sine tones and up to 12 dB with noise. Find out with `limiter_test` ([how](our-tools.md#limiter)) or with the test below before you rely on it.
- Limiters built into the amp: use them for peaks, the DSP for the average.
- Unknown speaker: be conservative, for example half the printed power (**Inference**), until there is a datasheet.
- Settings of the manufacturer always come before a formula.

## 5. Testing, without speakers

1. **Unplug the speakers** from the amp [L05](sources.md#l05).
2. Multimeter (true RMS, AC) at the output of the amp.
3. Sine 50 to 70 Hz for subs. For tops, many cheap meters only measure correctly up to 400 Hz, so choose a frequency within their range and take the filters into account.
4. Raise slowly. The voltage must stop at the calculated value.
5. Raise the input by another 6 dB: the voltage should hardly change.
6. Shut off, connect speakers, start quietly.

Danger: over 100 V can be present at large amps. Only Arne does this, with the amp off while connecting.

## 6. Headroom and crest factor

- Crest factor = peak above average. Sine 3 dB, club music at about 8 to 12, pink noise around 12, live music up to 20.
- With 12 dB, a 1000 W amp delivers about 125 W on average when the peaks just touch clipping.
- **A sine heats much more than music** at the same peak. Never let sine tones run loud for more than a few seconds.
- At high level, the voice coils get hot and lose 1 to 3 dB or more (power compression), subs first. The tone at 2 a.m. is not the one at the sound check [O02](sources.md#o02).
- A limiter that works all night means: too few speakers or wrong EQ. Look for the band that causes it.

## 7. How loud may it be? (Germany)

Not legal advice. Check the current texts, and what the permit of the club says.

| Rule | For whom | Value |
|---|---|---|
| **DIN 15905-5** | Audience | 99 dB(A) as an average over 30 min, 135 dB(C) peak, at the loudest place accessible. From 95 dB(A): hearing protection must be offered [R02](sources.md#r02) [P06](sources.md#p06) |
| **LärmVibrationsArbSchV** | Staff | From 80 dB(A) over 8 h hearing protection provided, from 85 mandatory [P06](sources.md#p06) |
| **TA Lärm** | Neighbors | Very low at night: indoors in neighboring flats 25 dB(A) [R02](sources.md#r02) |

**Measuring by the DIN** [P06](sources.md#p06):
- Blocks of 30 minutes, always from the full and half hour. (The same article mentions 2 hours in one place, the other sources say 30 minutes.)
- Meter of class 2 or better, calibrated.
- Our tool for it: `sound_level` ([how](our-tools.md#sound-level-in-the-evening)).
- If you can't measure at the loudest place, measure somewhere else and add the difference. Determine the difference beforehand with pink noise at both places.

**What the average means:** 25 minutes at 97 dB(A) and 5 at 103 give 98.8. A few loud tracks use up everything.

**Bass is hardly included in dB(A).** 50 Hz is weighted by -30 dB. More bass and fewer mids therefore feel loud with the same measured value, but the neighbors get it all.

**Hearing:** 85 dB(A) for 8 h is considered the limit; every 3 dB more halves the time. 100 dB(A) are 15 minutes. Wear earplugs while tuning, tune at moderate level, check loud only briefly.
