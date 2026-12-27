# The methods with our tools

**Read this when** you know what to do and need the way to do it with OSM, the bridge and the 4x4 Mini.

As of December 2026. If a tool behaves differently, the tool is right: its description is more current.

## 1. What is there

| Need | Tool |
|---|---|
| Play noise, measure, store, all others muted | `measure` |
| Read numbers | `read_curve`, `read_impulse` |
| Peaks, dips, comb, reflections of one curve | `analyze` |
| Compare two curves, calculated sum, time difference | `compare` |
| Average, spread and justified correction | `positions` |
| Did the filter do what was calculated? | `check_change` |
| Woofer to tweeter, several positions | `crossover` (**only above 700 Hz**) |
| **Sub to top, several positions** | `sub_top` |
| Less influence of noise, better bass | `measure` with `method` recorded or sweep |
| Reverberation time, room modes | `reverberation` (after `measure` with sweep) |
| Sound level by half hours (DIN 15905-5) | `sound_level` |
| Does the limiter react to peak or average? | `limiter_test` |
| Woofer in a closed box, bad contact | `closed_box` |
| Calculate a filter before setting it | `dsp_curve`, as a trace `dsp_trace` |
| Set, show, undo | `dsp_apply`, `dsp_propose`, `dsp_revert` |
| Limits of a speaker | `dsp_speaker` |

**In OSM itself**, also without Claude: Union (average with matched levels, spread, sum, subtract, apply, min/max), Windowing (cuts reflections off), target trace, delay, gain and polarity on stored traces, wavelength calculator, group delay, coherence, step, impulse, spectrogram.

### Things to know
- **Coherence is |γ|, not γ².** 15 dB of signal to noise is 0.98. See [measuring.md](measuring.md).
- `measure` needs `outputs`, otherwise the mutes stay as they are. The DSP settings end up in the notes; `check_change` and `crossover` need them.
- Changes to crossover, delay, polarity and routing stop running noise.
- Speaker limits: a frequency where none was known is free. `"none"` and every other change ask Arne in the popup, also when a project is loaded or a new one started.
- The DSP's test tone (`testTone`) needs the popup to turn on: none of OSM's noise limits apply to it. Use OSM's generator instead.
- Time references: **cable to the second input, ASIO.** The internal loop with WASAPI has a different delay at each start.
- Generator at most -12 dBFS and 60 s at a time, unless Arne allows more in the popup. The 85 dB(A) at the mic in the limits are **only stored, OSM does not check them yet**: watch the level yourself.
- **At the same generator level, a sweep is 13 dB louder on average than pink noise** (**Measured** in OSM: -3 and -16 dB). `measure` plays sweeps 13 dB lower on its own. `noise_start` does not.
- `method` recorded and sweep average in the complex plane: noise that isn't in the reference averages out, while the live display shows quiet ranges too loud. The recording exists only in memory, only while noise is running, and is deleted after the calculation. The mic also hears people.

### The 4x4 Mini
- 4 inputs, 4 outputs. **EQ only on the outputs**, 7 bands each: peak, shelves, passes, all-pass first and second order, ±12 dB, Q 0.4 to 128 (shelves up to 3).
- **Input EQ replacement:** identical band on all outputs concerned. Keeps the alignment.
- Crossover: Butterworth and Bessel 6 to 24 dB/oct, Linkwitz-Riley 12 and 24.
- Delay up to 680 ms in steps of 0.02 ms (7 mm).
- One limiter per output, no separate peak and RMS. See [limiters-and-level.md](limiters-and-level.md).
- Its Q for peaks and shelves differs from the usual cookbook formula. Always calculate with `dsp_curve`, never with a formula from somewhere else.
- **High pass of the sub also on the top**, so that both turn their phase equally: two EQ bands of type `highPass`, Q 0.54 and 1.31, together a 24 dB Butterworth. When that is worth it: [crossovers.md](crossovers.md#the-high-pass-turns-the-phase-of-the-sub-only). Calculate with `dsp_curve` first, then align with `sub_top`.
- With 4 outputs: two active two-way tops **or** tops with a passive crossover plus subs. Cardioid needs another output.

## 2. Recipes

### Before every session
1. `osm_status`, `dsp_state`. Is it the expected DSP, the expected preset, the ASIO device?
2. Interface **not** the default output of Windows.
3. Ask Arne which amps and speakers are connected, announce noise, start quietly.
4. Measure once with only one output. Coherence? Delay plausible? Second run the same?

### Speaker EQ
1. `measure` with one output, on axis, 1 to 3 m, 20 s.
2. In OSM: Windowing, or for mids and highs `analyze`: are dips reflections?
3. Two or three angles around the axis, then `positions`.
4. `dsp_curve` with the planned filters: measured + change = expected.
5. `dsp_apply`, `measure` at the same place, `check_change`.

### Woofer to tweeter
1. On axis: each output alone.
2. At 3 to 5 places at listening height: both together.
3. `crossover` with the planned changes. Look at the **worst** place in the table of delays.
4. A misfit above -10 dB: result unusable, find the reason.
5. Set, measure again at two places.

### Sub and top
`crossover` does not work here: it cuts off reflections, and that isn't possible for wavelengths of 3 m. `sub_top` calculates with the room instead.

1. Finish EQ, level and crossover first. Mic on the floor. Time reference by cable, ASIO.
2. At 3 to 8 places, **without moving the mic in between**: `measure` the sub alone, the top alone, and both together. In noise use `method` recorded or sweep.
3. `sub_top` with all places, `subOutputs` and `topOutputs` (first the output that plays down to the crossover, then the tweeter: it has to wait as well).
4. **`checkDb` first:** does the calculated sum match the measured one? Above 1.5 dB: stop, find the cause.
5. Read the table. `worst` is the average loss in the common range at the worst place: -1 dB is good. `cyclesOff` far from 0: a whole cycle off, see [the trap](sub-top-alignment.md#4-the-trap-a-whole-cycle-off).
6. Two settings are often equally good, for example normal +1.3 ms and inverted -3.5 ms. **Physics:** the high pass of the sub turns its phase. Let the kick drum decide.
7. `dsp_apply` with `changesForDspApply`, measure both at two places, compare with the calculation.
8. Polarity test: invert the sub, there must be a deep hole. Turn back.

To try another crossover without noise: the same call with `changes`.

### Room, dance floor
1. Sketch with 5 to 8 places in a zigzag, not in one line, away from walls.
2. For left: `measure` at all places. Then right, separately.
3. `positions` for each side. `correction` is already reduced by the spread.
4. Don't copy all rows as filters. Look for the 1 to 4 broad areas with a large value.
5. Target curve in OSM as target trace.
6. Set the filter identically on all outputs concerned.
7. Verify with `check_change` at one old place, and look at one new place.

### Finding the best place for the sub
1. Same settings, same level, one sub.
2. For each candidate place: `measure` at 5 to 8 places on the floor.
3. `positions` with `fmin` 30, `fmax` 120 and `reference` "none": compare the **spread**, then the level. The normal reference from 300 to 3000 Hz makes no sense for a sub.

### Reverberation and modes
1. `measure` with `method` sweep, 3 to 6 places, not close to the speaker.
2. `reverberation` for each, then average the places. One place alone scatters by about 8 % at 125 Hz and 1 s (**Physics**, simulated).
3. An empty value means too much background noise, not "no reverberation". More sweeps or a little louder.
4. `Modes` are frequencies that ring longer than their neighbors. Only EQ them if the level there is too high at most places.

### Sound level in the evening
1. **Calibrate the level of the mic** with a calibrator or against a class 2 meter. Without that, all numbers are meaningless.
2. Pink noise at the mic and at the loudest place of the audience: the difference is `correctionA` and `correctionC`.
3. `sound_level` start. OSM writes one line per second (levels only, no sound) and goes on without Claude, until stop or until OSM is closed. It does not continue on its own after a restart of OSM.
4. `sound_level` read: every half hour, and how loud the rest of the current one may be.

OSM can also show Leq itself (chart type meter), but it only looks at 1/8 of each second. The log is complete. Neither replaces an official measurement.

### Limiter
Calculate, tell Arne the calculation, `dsp_apply`, **popup**. Then the test without speakers. Compare again after every preset.

**Peak or average?** `limiter_test`, once per DSP model:
1. **No amp on this output.** Cable from the DSP output to the mic input of the interface, phantom power off.
2. Set the limiter for the test (popup): attack 1 ms, release 1 s or more, highest ratio, threshold about 15 dB below the highest level. With a slow attack, a peak detector looks like an average one.
3. Run it, then restore the old limiter.

## 3. Names for traces
Short, OSM cuts off long names: what, side, place. `TopL-3`, `Sub-3`, `Sum-3`, `TopL-3 EQ`. Everything else into the notes: distance, height, angle.

## 4. Known gaps

The gaps found while writing this folder are closed (December 2026): `sub_top`, `reverberation`, `sound_level`, `limiter_test`, `method` and `reference`. **All of them were only tested with simulated rooms, speakers and limiters**, and through OSM's internal loop. Compare the first results in a real room with something known.

Still open:

| Gap | Why it would help |
|---|---|
| OSM does not check the 85 dB(A) at the mic | The limit would protect ears, not only the generator |
| The level log doesn't resume after a restart of OSM | A crash leaves a hole in the evening |
| Peak or average of the Mini's limiter | The tool exists, the test on the device is missing |
