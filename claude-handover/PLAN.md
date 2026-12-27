# Plan: Claude measures and tunes the PA with Open Sound Meter

Written 2026-12-24. Status (2026-12-25): **phase 1 is done, phase 2 and 3 are built.** The driver is tested on the real 4x4 Mini. All filters of the DSP are measured, and the calculation is corrected (phase 2). Next: phase 4, safe measuring.
Background is in [HANDOVER.md](HANDOVER.md). Where the two differ, this plan applies: the handover still recommends starting without OSM changes.

## 1. Goal

A laptop in a club runs OSM. Arne mostly talks to Claude and watches OSM while it works. Claude:

- suggests mic positions; Arne moves the mic,
- takes the measurements,
- tunes the DSP (the t.racks DSP 4x4 Mini),
- can do everything in OSM that Arne can do in the UI,
- can read the raw data, in full or for a chosen range,
- explains what it sees and checks its own results.

OSM also becomes a complete frontend for the DSP: Arne can control the DSP there, with or without Claude, and sees every change Claude makes.

This runs without confirmations: Claude does not ask before noise or DSP changes. **Where there is a limit, OSM asks Arne in a popup, and Claude waits for the answer** (decided by Arne on 2026-12-25, replaces the lock of the limiter): limiter, crossover beyond the limit of a speaker, turning off or loosening a high pass or low pass whose limit is unknown, noise beyond the limits, changing one of these limits or setting a speaker limit to "none" (also by loading a project or starting a new one), turning on or changing the DSP's test tone, overwriting one of Arne's presets, recalling a preset with unknown content.

## 2. Main decisions

| Topic | Decision | Reason |
|---|---|---|
| Connection to Claude | One local MCP server, called "the bridge" here, in TypeScript on Node.js | Works in Claude Code and Claude Desktop |
| One server or two | One server for OSM **and** the DSP | Safety rules span both, e.g. fade out the noise before changing a crossover |
| Order | **The OSM extension comes first** (decided by Arne on 2026-12-24) | Arne wants to watch Claude work in OSM from the start |
| Full UI control | A small extension in Arne's OSM fork | The stock protocol cannot do it (section 5) |
| Stock remote protocol | Not used by the bridge | The extension covers it, so two connections are not needed |
| What goes where | OSM: whatever needs its internals. Bridge: everything else, such as analysis, EQ calculation and tuning procedure | A crash in the bridge does not stop OSM, and its logic can be changed without a C++ build |
| DSP control | **The driver is in OSM**, with a DSP window for Arne. The bridge reaches the DSP through OSM | Only one program can use the DSP at a time, and the window must also work without Claude |
| Other DSPs later | The window and the bridge only know a general DSP model; each device gets its own driver | Arne wants to use different DSPs later |
| Safety limits | **Stored in the OSM project file, edited in OSM's settings window** (decided by Arne on 2026-12-24), enforced by OSM | They depend on the venue and speakers. OSM controls both the noise and the DSP, so it can enforce them in one place |
| Settings | One settings window in OSM for everything new | One place for Arne |
| Confirmations | None, and no arming. Only what a limit forbids needs a click in a popup in OSM | Decided by Arne on 2026-12-25. Settings which have to be changed first were annoying |
| Client | Claude Code recommended | It can also run its own analysis scripts on the saved raw data |

### Location
The bridge lives in this repository, in the subfolder `bridge/` (decided by Arne on 2026-12-24):

```
bridge/
  src/osm/        connection to OSM
  src/dsp/        DSP access through OSM, filter calculation
  src/analysis/   smoothing, averaging, EQ calculation
  src/safety/     heartbeat, checks during a measurement
  test/
  sessions/       recorded data and reports, not in git
```

- The bridge is not part of the OSM build. The OSM extension is separate, in `src/control/` (section 5).
- `bridge/` gets its own `.gitignore` for `node_modules/`, `dist/` and `sessions/`. Session data can contain details about the club and does not belong on GitHub.

## 3. System overview

```
 Arne <--chat--> Claude <--MCP--> Bridge --127.0.0.1--> OSM ---> audio interface
                                    |                        |
                                    |                        +--USB--> DSP 4x4 Mini
                                    |
                                    +--> session folder

 Audio:
 interface out 1 --> DSP in --> DSP outs --> amps --> speakers --> mic --> interface in 1
 interface out 2 --> interface in 2   (reference, taken BEFORE the DSP)
```

**The reference must be taken before the DSP.** OSM then measures DSP + amp + speaker + room, and every DSP change becomes visible. With the reference taken after the DSP, the EQ would cancel out of the result.

OSM can also use its own generator signal as the reference, without a cable. A cable is better: both signals then pass through the same converters and buffers, so the measured delay does not depend on Windows audio latency.

## 4. What the bridge offers Claude

### Reading data
| Tool | Purpose |
|---|---|
| `status` | Sources, settings, levels, clipping, generator, DSP state |
| `read_curve` | Magnitude, phase, coherence. Range `fmin`-`fmax`; resolution 1/3 to 1/48 octave **or raw** |
| `read_impulse` | Impulse response for a time range |
| `analyze` | Calculations on the full raw data: peaks, dips, comb spacing, band levels, crossover phase |
| `compare` | Difference between two traces, or between prediction and measurement |

Every trace Claude reads is also saved in full resolution in `bridge/sessions/`. Claude can come back to it later or analyze it with a script.

**Zooming in shows all measured points, but it does not add resolution.** That is set when measuring:

| OSM mode (48 kHz) | Point spacing | Time window |
|---|---|---|
| FFT12 | 11.7 Hz | 85 ms |
| FFT14 | 2.9 Hz | 341 ms |
| FFT16 | 0.73 Hz | 1365 ms |
| LTW | 24 points per octave, 264 in total | about 1365 ms in the bass, about 4 ms at 20 kHz |

LTW is the default for overviews: fine enough in the bass, and with few late reflections in the highs. For a closer look in the bass, Claude measures again with FFT16.

### Acting
| Tool | Purpose |
|---|---|
| `measure` | Complete run: check, fade in, wait, record, fade out, evaluate, save |
| `noise_start` | Starts the noise for a given time, with fade-in and ceiling |
| `noise_stop` | Fades out in less than half a second. Always allowed |
| `dsp_state`, `dsp_describe` | All settings, levels, presets; what the device can do |
| `dsp_apply` | Apply a set of changes, read them back, compare |
| `dsp_history`, `dsp_revert` | List of changes and backups; undo one, go back to a point, restore a backup |
| `dsp_preset` | Read, recall and store presets |
| `dsp_curve`, `dsp_trace` | Calculated curve as numbers, also with planned changes, or as a trace in OSM's charts |
| `dsp_propose` | Show an idea in the DSP window without applying it |
| `dsp_speaker` | Enter speaker model and crossover limits of an output |
| `propose_eq` | Calculate filters that the DSP can really set |
| `osm_devices` | Audio devices with channels and sample rate |
| `osm_*` | Traces, charts and settings in OSM (section 5) |

Claude can start the noise itself. Every start has a time limit, so noise never keeps running because something was forgotten or crashed.

## 5. Full control of OSM

OSM's UI is written in QML and works on a few C++ objects (`sourceList`, `generatorModel`, `targetTraceModel`, `applicationAppearance`, charts). Their properties and methods can be listed and called at runtime. The stock remote server only exposes individual sources and the generator.

| Area | Stock OSM 1.5.2 | With extension |
|---|---|---|
| Measurement settings (FFT, average, delay, gain, window) | yes | yes |
| Store a trace, rename it, change its color | yes | yes |
| Generator type, level, on/off | yes | yes, with ceiling, fade-in and time limit |
| Generator device and output channels | no | yes |
| List and select audio devices | no | yes |
| Add or delete sources, show or hide them | no | yes |
| Math sources, filters, equalizers, windowing, groups | only change simple settings of existing ones | yes |
| Open, save, import, export, load mic calibration | no | yes |
| Target curve | no | yes |
| Charts: number, type, zoom, smoothing, options | no | yes |
| Image of a chart, so Claude sees what Arne sees | no | yes |
| Turn on "Server" and "Generator" after starting OSM | no, Arne clicks | yes |

### The extension
A new module in the fork, `src/control/`, with few changes to existing files so that upstream updates remain easy to merge:

- Listens on `127.0.0.1` only and requires a token.
- Functions: `describe`, `get`, `set`, `invoke`, `data` (with frequency range), `grab` (chart image), events.
- Runs on OSM's GUI thread and takes the data lock when reading. The stock protocol does not take that lock.
- **Dead man's switch:** if the bridge stops sending a heartbeat, OSM turns the generator off by itself.
- **Fade in the audio data:** the level control of the generator is not moved. If OSM's interface hangs for 3 s, the audio part goes silent on its own.
- Generator ceiling, fade-in and time limit are also enforced inside OSM, for every start that comes from the bridge. They do not affect Arne's own use of the generator.

### The settings window
One window in OSM for everything new, opened from the menu and with a shortcut:

| Page | Content | Stored in |
|---|---|---|
| Claude | Connection on/off and status, list of what Claude did | This PC |
| Limits | Noise limits from section 7 | Project |
| Speakers | Per DSP output: speaker model, **lowest allowed high pass, highest allowed low pass**, source of each value | Project |
| DSP | Device and connection, preset slot for the result | Device: this PC. Slot: this PC |
| Measuring | Target curve, SNR thresholds, number of recordings | Project |

A STOP button for the noise is visible in the main window whenever Claude is connected.

**In the project file** the settings get their own section, `claudeControl`, next to the list of traces. Project files are JSON, and stock OSM ignores sections it does not know, so it can still open them. It drops the section when it saves the file, though. A project without this section gets the default limits, not "no limits".

The wavelength calculator is not remote controlled; Claude calculates that itself.

### Building it
Needed: Qt 5.15 and the Microsoft C++ compiler. Neither Qt in its default folder nor Visual Studio was found on this PC.

1. **Install both locally (recommended).** The extension now comes first and needs many short rounds of change, build and try. Visual Studio Build Tools are available through `winget`, Qt 5.15.2 from Qt's download server.
2. GitHub Actions in the fork. Nothing to install, but every attempt needs a push and a wait, and debugging is hard. Useful later for finished versions.

The first build is **unchanged** v1.5.2. If something does not work afterwards, it is clear whether the build or the extension is the cause.

ASIO support additionally needs Steinberg's ASIO SDK during the build.

## 6. The DSP

Two independent projects have documented the USB protocol of the Mini, and they agree on the commands needed here: [miniDSP-Linux](https://github.com/IMBArator/miniDSP-Linux) (GPLv3) and [DSP4x4-Studio](https://github.com/Darkmind64/DSP4x4-Studio) (MIT). A third project, [openDSP-4x4](https://github.com/GlassOnTin/opendsp-4x4) (AGPL), even has an MCP server, but for the Mini **Pro** and Linux only. OSM gets its own small driver, written in C++.

| Function | Range | Step |
|---|---|---|
| Parametric EQ | 7 bands per **output**, none on the inputs | |
| - Gain | +-12 dB | 0.1 dB |
| - Frequency | 19.7 Hz - 20.16 kHz | 1/30 octave |
| - Q | 0.4 - 128 (shelves and passes up to 3 in the original software) | about 6 % |
| - Types | peak, low/high shelf, low/high pass, all-pass 1st/2nd order | |
| Crossover per output | high and low pass, Butterworth/Bessel 6-24 dB/oct, Linkwitz-Riley 12/24 dB/oct | 1/30 octave |
| Delay per output | 0 - 680 ms | 1 sample = 0.021 ms = 7 mm |
| Gain | -60 to +12 dB | 0.1 dB above -20 dB |
| Also | mute, polarity, 4x4 routing, limiter, 30 user presets | |

What this means for the design:

- **EQ is calculated directly on the DSP's steps** instead of being rounded afterwards.
- **Changes are audible immediately.** If noise started by Claude is running, it is faded out before changes to crossover, delay, polarity or routing.
- **Every change is read back** and compared with what was requested.
- **Only one program can use the DSP at a time.** The original software must be closed.
- **The original state is saved** when OSM connects, in `dsp-backups` in OSM's data folder, unless it is already there.
- **The driver checks the model** and refuses to write to anything other than `4x4MINI V010`.

### Allowed commands
The driver has a fixed list of commands; everything else is impossible to send. The list matters: according to the DSP4x4-Studio notes, command `0x08` puts the device into its bootloader and erases presets.

| Group | Commands | Arne | Claude |
|---|---|---|---|
| Read | `10 12 13 14 27 29 40` | yes | yes |
| Change | `31 32` crossover, `33 3c` EQ, `34` gain, `35` mute, `36` polarity, `38` delay, `3a` routing, `3d` name, `3e` noise gate, `3b` link | yes | yes |
| **Limiter** | `30` | yes | **after a click in the popup** |
| Recall a preset | `20` | yes | yes. Popup if its content is unknown or if it changes the limiter |
| Store a preset | `26 21`, never slot 0 | yes | free presets, or the one Arne has selected for Claude. Popup for others |
| The DSP's own noise | `39` | yes | turning it off is free. Turning it on or changing it **after a click in the popup**: OSM's limits for noise (ceiling, fade-in, time limit) do not apply to it, so Claude uses OSM's generator instead |
| Lock with PIN | `2d 2e 2f` | not built in | not built in |
| Bootloader, factory reset, raw memory, reboot | `04 08 1a 23 25` and everything unknown | not built in | not built in |

The last two rows are missing for technical reasons: they can lock the device for good or erase its presets.

**Not as documented (found on Arne's device on 2026-12-25):**
- **`24` followed by `28` does not only read a stored preset, it loads the preset into the running settings**, limiter included. The driver therefore cannot send it. The content of a preset is only known to OSM if OSM has stored or recalled it since the connection. For all others OSM asks Arne before Claude recalls them.
- The bypass bits of the EQ bands are 16 bits per output (memory 412-419), not 8. "EQ off" is one bit per output in byte 428.
- Linked channels: OSM writes a change to all of them itself. Whether the device would also do that is not known.
- One change takes about 150 ms, including reading everything back.

**Recalling a preset or copying a channel also overwrites the limiter.** OSM therefore compares the limiter values first. If they differ, it asks Arne in the popup. The same applies when Claude goes back to an earlier state or restores a backup.

### The DSP window in OSM
A complete frontend that also works without Claude:

| Part | Content |
|---|---|
| Overview | Inputs, routing and outputs with level meters, mute, polarity, gain, limiter and clip display |
| Output | EQ curve with draggable points, a table with exact values, crossover, delay in ms or meters, limiter |
| Input | Gain, mute, polarity, noise gate |
| Presets | List, store, recall, compare two, save as a file, restore |
| **Changes** | Every change with time, old and new value, **who made it (Arne or Claude) and Claude's reason**. Undo one change or go back to any point |
| **Proposals** | Claude's planned EQ appears next to the current one, so Arne sees what is about to change. Claude does not wait for an answer |

- Not built yet: highlighting what Claude has just changed, and comparing two presets.
- **The DSP's calculated curve is available as a trace in OSM's charts.** The filters and the measurement can be seen in one chart.
- Arne can change things at any time. The bridge is told immediately. Not built yet: discarding a running measurement, because its result would mix two settings.
- Claude's noise limits do not apply to Arne. Not built yet: a warning when a high pass that protects a speaker is lowered.

### Support for other DSPs
- **Each driver describes its device:** number of inputs and outputs, EQ bands, filter types, value ranges and steps, delay, limiter, presets, meters.
- **The window is built from this description.** What a device does not have is not shown. No part of the window or the bridge contains anything specific to the 4x4 Mini.
- **Rounding to the device's steps happens in the driver**, so EQ calculation uses the right steps for each device.
- **The connection is separate from the driver:** USB now, network or serial later.
- **A simulated DSP is the second driver.** It allows testing without a device. It gets different numbers of channels and bands on purpose, so that hidden assumptions about the 4x4 Mini show up.

A new DSP then needs a new driver and nothing else, as long as its functions fit the general model. Special functions such as FIR filters or dynamic EQ would need an extension of the model.

## 7. Safety

### Before a session
- Arne has a physical way to mute the PA within reach. This is the only stop that works in every failure.
- The limits come from the open project and can be changed in the settings window at any time.
- OSM enforces them automatically: before anything beyond a limit happens, a popup asks Arne. It shows old and new values and the reason. Refused or not answered within 5 minutes: nothing changes.
- The popup belongs to exactly these values. If something changes in the meantime, OSM asks again.
- **OSM enforces this** (`src/control/approval.h`). The bridge has no command to answer the popup. It stays in front, never takes the keyboard, and "Allow" works only after 0.7 s, so that nobody allows something by accident.

### Noise limits (defaults for a new project, Arne decides)
These only concern the noise. The DSP has the limiter and the crossover limits below.

| Limit | Value |
|---|---|
| Generator start | -50 dBFS, then a smooth fade-in of 4 dB per second |
| Generator ceiling | -12 dBFS |
| Level at the mic | 85 dB(A) slow, once the mic is level-calibrated. **Only stored so far, not checked** |
| Longest noise per measurement | 60 s |
| Signals | Pink noise, music noise and sweeps |

Without a level-calibrated mic, the bridge does not know the real sound level. It can then only limit the generator and watch for unexpected jumps. A sound level meter or calibrator is therefore recommended before working in the club.

### Crossover limits per output
Claude may change the high pass and low pass of every speaker. The output page of the DSP window holds a limit for each, saved in the project: how low the high pass and how high the low pass may be set.

| State | Meaning |
|---|---|
| **Not set** (default) | The filter which is there may protect a speaker: OSM asks Arne before Claude turns it off, sets a high pass lower or a low pass higher. The other direction is free, and so is a flatter slope (decided by Arne on 2026-12-25). Claude finds the limit before there is signal on a speaker |
| Set to a value | OSM asks Arne in the popup before Claude goes beyond it, including through a preset or a copied channel |
| No limit | Deliberately chosen, e.g. for the low pass of a full-range top. Claude can only set it after a click in the popup, also where no limit was known |

Entering a frequency where none was known is free: that is the datasheet workflow below. Every other change of a limit asks, also when a project is loaded or a new one started.

- **Finding a limit:** Claude asks for the speaker model and looks it up in the manufacturer's datasheet, or Arne gives the value. Claude enters it together with the source, so it can be checked later.
- If the datasheet is unclear, Claude asks instead of guessing. The lower end of the stated frequency range is not automatically a safe high pass; a recommended high pass is.
- This happens once per speaker. After that, the value is saved in the project.

### If something fails
| Failure | Reaction |
|---|---|
| Internet or Claude drops out | `measure` finishes or aborts by itself and fades out |
| Bridge crashes | OSM's dead man's switch turns the generator off |
| Input clips, level jumps, reference is missing | Fade out, report, no automatic retry |
| DSP does not answer or reads back wrong values | Fade out, stop making changes, offer to restore |
| OSM or Windows hangs | Physical mute. The DSP keeps working with its last settings |

### Working together
Claude suggests a mic position, Arne moves the mic and says when it is in place. That is information, not a confirmation: Claude has no other way to know. Everything else runs on its own.

## 8. Measuring correctly

Points from OSM's source code that the bridge has to account for:

1. **OSM's coherence is |γ|, not γ².** Many textbooks and programs use γ². An OSM value of 0.95 corresponds to γ² = 0.90.
2. **Coherence always uses 21 frames, one every 80 ms**, regardless of the average setting. With long windows these frames overlap strongly, so there is less independent information in them. Simulated with OSM's formula for two unrelated signals, where 0 would be ideal:

   | Mode | Typical value | 90 % of values below |
   |---|---|---|
   | FFT12 | 0.19 | 0.34 |
   | FFT14 | 0.26 | 0.46 |
   | FFT15 | 0.36 | 0.60 |
   | FFT16 | 0.51 | 0.79 |

   Up to FFT14, coherence is a usable check. At FFT16, and probably in the LTW bass with its equally long windows, it is a weak one. With noise as loud as the signal, OSM still shows about 0.72, just above its default threshold of 0.7. An SNR of 10 dB corresponds to about 0.95.
3. **OSM averages the ratio |mic| / |reference|** per frame. Noise therefore does not average out; it raises the result. Dips look shallower and quiet ranges louder than they are.
4. **Fixed on 2026-12-27, a bug of the original OSM:** before the FFT, OSM removes the constant offset from each window. It subtracted the sum of the samples instead of their average, which made the offset about 65536 times larger with FFT16. The rounding of 32 bit numbers then spread it to the sample rate divided by powers of two and the multiples of that (at 48 kHz for example 3, 6, 9, 12 and 15 kHz). Single points there were wrong by up to 1.5 dB, their neighbours were not. The fix is one division in `FourierTransform::fast()`, and `room.test.ts` checks these points. The background of the impulse response also became lower, with FFT16 from -74 to -101 dB. LTW was never affected, it doesn't subtract an offset. **Traces stored before that with a fixed FFT size still contain the error.**

Coherence stays the first check. Because of these points, the bridge adds two more:

- **Measure the noise floor first** with the generator off. This gives the signal-to-noise ratio per band. Error caused by noise: about 0.4 dB at 10 dB SNR, 0.14 dB at 15 dB. Below 10 dB a band is not used, and EQ needs 15 dB.
- **Take several independent recordings**, spaced at least one window length apart. Their spread shows the real uncertainty.

Windows also needs attention: OSM uses WASAPI in shared mode. Input and output must run at the same sample rate, and **Windows notification sounds must not be able to reach the PA**.

**Windows' effects are bypassed** (found and fixed on 2026-12-25): Windows 11 runs noise suppression for voice on inputs. It removed pink noise by about 80 dB while Windows' own level meter still showed the signal. OSM now opens all WASAPI devices in raw mode. Focusrite's driver doesn't support that (OSM logs a warning), but the signal arrives unchanged with it. Sign of the problem with another driver: Windows shows a level and OSM almost none. Then switch off the enhancements in Windows.

**Use ASIO where the interface has a driver for it** (since 2026-12-25, `build.cmd` loads the SDK from Steinberg, GPLv3). For the Scarlett: install Focusrite's driver, then select "Focusrite USB ASIO" for the generator and the measurement. Advantages: no Windows mixer, and a constant delay.

**The Scarlett must not be the default output of Windows.** Installing Focusrite's driver makes it the default, and then every program can play into the PA, also while OSM uses ASIO. Check this before every session.

**With WASAPI, the internal loop is not a time reference.** Its delay changes with every start of the noise (measured: 74.5, 146.6 and 76.6 ms, with Focusrite's driver 254 and 320 ms), because output and input are started separately. With ASIO it was 732 samples (15.25 ms at 48 kHz) at three starts out of three. The reference for delays, alignment and comparing phase stays a cable to the second input: both inputs belong to the same stream, whatever the driver does.

### Sanity checks
| Check | Detects |
|---|---|
| Reference present, clean, not swapped with the mic | Cabling faults |
| Mute each DSP output once at low level | Wrong channel assignment |
| Delay is repeatable and fits the distance | Wrong delay, reflection instead of direct sound |
| Second run matches the first within 0.5 dB | Noise, movement, unstable setup |
| +3 dB from the generator gives +3 dB at the mic | Limiter or compression |
| **Measured change matches the calculated filter** | Wrong output, moved mic, wrong filter model |
| Result at a position that was not used for the EQ | EQ that only fits the measured positions |

The second to last is the strongest: we know exactly what a DSP filter should do, so the difference between before and after must show exactly that. If it does not, Claude stops and looks for the cause.

## 9. Tuning procedure

1. **Record the setup:** room size, speakers, amps, which DSP output feeds what. Arne provides photos or a sketch. Claude finds the crossover limits (section 7).
2. **Back up the DSP** and check the routing at low level.
3. **Measure each speaker group on its own** with the others muted. The first position is on axis, close enough for the direct sound to dominate.
4. **Speaker EQ:** correct what belongs to the speaker, meaning what appears at all positions.
5. **Sub to top:** compare the phase around the crossover, set delay and polarity. Two groups at equal level add up to +6 dB at 0°, +3 dB at 90°, 0 dB at 120°, and cancel at 180°. Check: the calculated sum of the individual measurements must match the measured sum.
6. **Audience area:** usually 5-8 positions on the dance floor, left and right measured separately. Together they create comb filtering that moves with the mic.
7. **Room EQ:** few, broad filters, mainly in the bass. Target curve agreed with Arne.
8. **Verify** at the old positions and at one new one.
9. **Listen** to known music. Arne decides.
10. **Store** in the chosen preset and write the report.

### When EQ is allowed
The correction depends on how consistent a deviation is across positions:

`correction = -mean x mean² / (mean² + spread²)`

A 6 dB peak found everywhere is corrected almost fully. With 6 dB of spread between positions, the correction is halved. Boosting narrow dips is usually pointless: they mostly come from cancellation, and more level raises the direct sound and the reflection equally. It only costs amplifier power.

There is no fixed limit for boost or cut besides the DSP's own range of +-12 dB. Before a boost, Claude checks two things and states the result: does the dip belong to the speaker, and is there enough headroom? Every +3 dB doubles the amplifier power needed at that frequency.

### Mic positions
Claude suggests positions with a reason ("3 m left of center, two thirds back, because ..."). After each one, it decides whether another would add information. If the average barely changes any more, it is enough.

### Explanations
Claude explains each step in this order: what was measured, how reliable it is, the physical cause, what follows from it. It separates **measured**, **calculated** and **assumed**. This goes into a project instruction file that is loaded in every session.

## 10. Phases

Each phase ends with a test. The next one starts only after it passes.

### Phase 0: Build OSM
- Install the build tools and build unchanged v1.5.2.
- Connect the interface, reference cable and mic.

**Status 2026-12-24:** build tools installed (Visual Studio 2022 Build Tools, Qt 5.15.2 in `C:\Qt`). Unchanged v1.5.2 builds, runs, and shows a live input signal. Built without ASIO. Still open: the measurement by Arne.

**Done when:** our own build runs, and Arne can take a normal measurement with it by hand.

### Phase 1: Claude works in OSM, Arne watches
Built in small steps, each of which can be seen in OSM:

1. Control module with token, `describe`, `get`, `set`, `invoke`, and the bridge as its counterpart.
2. Remove the splash screen: the About window no longer opens on startup. It covers the charts, also in Claude's images. It stays available from the menu and the logo.
3. Settings window with the pages Claude and Limits, STOP button, and storage in the project file.
4. Generator: ceiling, fade-in, time limit, dead man's switch, then `noise_start` and `noise_stop`. From here on, Claude starts and stops the noise.
5. Traces: add, rename, color, show, hide, store, delete, group.
6. Charts: number, type, zoom, smoothing, and images for Claude.
7. Reading data: `read_curve`, `read_impulse`, `analyze`, `compare`.
8. Files, mic calibration, target curve, math sources, filters, equalizers, windowing, audio devices.
9. **Chat with Claude inside OSM** (decided by Arne on 2026-12-25), because OSM runs in fullscreen and switching windows is a nuisance. See below.

**The chat panel (step 9)**
- A panel beside the charts, opened with Ctrl+J, from the menu or with the button in the side bar. A separate window would disappear behind the maximized window.
- **If the chat is open in VS Code with Remote Control (`/rc`), the panel shows its live page on claude.ai.** Arne can write in both places, nothing has to be closed. OSM finds the chat by itself. The page needs one login to claude.ai inside OSM; the login is stored in `%LOCALAPPDATA%`, never in the repository.
- Otherwise the panel continues the chat itself with Claude's official Agent SDK (`bridge/src/chat/host.ts`, started by OSM). Then a chat can only be used in one place at a time: two programs would split it into two versions.
- OSM tools run without asking. Everything else follows the auto mode; if that wants to ask, the question appears in the panel.
- The chat is not part of the control interface, so Claude cannot write messages in Arne's name.
- Files: `src/control/chat.*` (chats), `src/control/webpage.*` (browser component WebView2 of Windows), `qml/claude/ChatPanel.qml`.

**On the club laptop** (decided by Arne on 2026-12-25)
- Clone the branch, run `build.cmd`, open the folder in VS Code, start `Start OSM.cmd`. No binaries on GitHub, the laptop builds the source itself. `build.cmd` names missing tools and the commands to install them.
- Claude has to run on the same computer as OSM, because the bridge only connects locally. Writing from another device works through Remote Control.
- Chats stay on the computer where they were started. A new chat on the laptop gets its knowledge from `CLAUDE.md` and this plan, so both have to be kept up to date.
- **The repository is public:** no credentials or other secrets. Everything new is scanned before a commit.

**Status 2026-12-25:** all steps built. Build with `build.cmd`; the program is `app\OpenSoundMeter.exe`. The bridge is registered in `.mcp.json`.

Tests: `npm test` in `bridge/` (without OSM), `npm run test:chat` (real Claude in a small chat of its own), `npm run test:osm` with `OSM_EXE` set (starts its own OSM, no sound), `src/control/test/fade_test.cpp` (fade in the audio data).

The level is exact: through OSM's internal loop, a sine at -20 dBFS peak reads -23.01 dB RMS and white noise -24.77 dB, as calculated.

**First real measurement 2026-12-25**, Scarlett 2i2 at 44.1 kHz, output 1 by a split cable to input 2 and DSP input 1, amps off, internal loop as reference: +2.2 dB, flat within about 0.1 dB from 20 Hz to 16 kHz (1/3 octave), coherence at least 0.99, 55 dB between signal and noise floor, no measurable crosstalk to input 1. Over ASIO at 48 kHz the curve is the same (+2.2 dB, 2.32 dB at 16-20 kHz).

**Fixed on 2026-12-25:** OSM could crash when a WASAPI input was closed, also while loading a project at the start. The audio thread wrote into an object that was already deleted (an error of the original OSM). Every closing did that; in a test with 300 of them, none does any more.

**Still open:** the limit for the level at the mic is stored, but not enforced yet; it needs a level-calibrated mic (phase 4).

A cable from output to input is enough for testing. Amps and speakers are best left disconnected until phase 4 has passed. Before deleting traces or opening a session that replaces the current one, the bridge saves the current session.

**Done when:** every row of the table in section 5 works, values from the bridge match OSM's display, and Claude explains a real trace correctly while arranging the view for Arne.

### Phase 2: DSP driver on the bench, no speakers
- General DSP model, simulated DSP and the driver for the 4x4 Mini in OSM.
- Connect: interface out -> DSP -> interface in. No amp. Claude starts the noise.
- Read the DSP model by USB.
- First read and back up, then write individual parameters.
- Measure all filter types and compare them with the calculation. Done.

**State 2026-12-25:** driver, simulated DSP and a copy of the Mini at protocol level (for tests) are built. Tested on the real device: every kind of value arrives and is read back, the limiter was refused, and going back restores all 450 bytes of the memory. Not tested on the device, on purpose: limiter, test tone, storing and recalling presets.

**EQ measured on 2026-12-25** (output 1, each filter relative to the same output with all bands off, 45 Hz to 3.8 kHz): all 7 types agree with the calculation within 0.03 dB rms, 0.2 dB at most (high pass 0.05 and 0.4, the largest deviation at 50 Hz where it is already 24 dB down).
- Peak and shelves use the definition of Q by Zoelzer, not the one of the "Audio EQ Cookbook" as assumed before. That would have been up to 3.5 dB wrong for a peak and 9 dB for a narrow shelf.
- The first order all-pass is inverted at low frequencies.
- The measured values are a test in `bridge/test/dsp.test.ts`.
- The path through the DSP also has a high pass of first order at about 6 Hz, probably the coupling of the converters. Not in the calculation.

**Crossovers measured on 2026-12-25** (output 1, high pass 199 Hz and low pass 3032 Hz at once, down to -30 dB): all 10 types agree within 0.05 dB rms. The largest deviations, up to 0.5 dB, are below 65 Hz where the high pass is already 24 dB down or more. The Bessel types needed a small correction (scaling after the bilinear transform). A peak at 10 kHz and a high shelf at 6 kHz agree within 0.03 dB.

**Found on the way:** OSM restored the audio devices before the list of ASIO drivers was loaded, and then silently used the default device of Windows, so noise came out of the PC speakers. Now it switches when the driver appears, and Claude's noise is refused while the selected output is missing.

**Done when:** measurement and calculation agree within 0.3 dB, and a restore returns the exact original state.

### Phase 3: DSP window in OSM
Requested by Arne on 2026-12-24.

1. Overview with routing, levels, mute and gain.
2. Output page with EQ curve, crossover, delay and limiter; input page.
3. Change list with origin, reason and undo.
4. Proposals from Claude, and the DSP curve as a trace in the charts.
5. Presets and files.
6. Limits of the speakers (on the output page) and choice of the device (page Presets).

**State 2026-12-25:** built (`qml/dsp/`, Ctrl+Shift+D). Tested with the simulated DSP and the copy of the Mini. What is still missing is marked in section 6.

**Done when:**
- Arne can do everything the original software does without it, except the PIN lock and factory reset.
- A change by Claude appears in the window immediately, and a change by Arne reaches Claude immediately.
- The same window works with the simulated DSP without any change to its code.

### Phase 4: Safe measuring
- `measure`, noise floor, all limits, settings page Measuring.
- Check that Claude cannot change the limiter or exceed a crossover limit without the popup, including presets, copies and restore.
- Provoke failures: pull the reference cable, kill the bridge, disconnect the internet, unplug the DSP. Still without speakers.

**Done when:** the noise stops by itself in every case.

### Phase 5: Tuning on the bench, then at home
- EQ calculation, sub/top alignment, prediction and check.
- Bench test: the DSP itself simulates a faulty speaker on some of its bands; Claude has to find and correct the error with the others.
- Then one small speaker at low level.

**Done when:** the result is reproducible and better at a new position too.

### Phase 6: Club
- Empty club for the first session, enough time, old preset ready to restore.
- Claude measures and tunes on its own; Arne moves the mic, watches and asks questions.

**Done when:** a full session runs without the bridge having to be corrected.

## 11. Open questions for Arne

**Needed for phases 0-1**
1. Which audio interface and which measurement mic, and is there a calibration file? It needs 2 inputs and 2 outputs. Windows only shows a generic USB audio device.
2. ~~Is this PC the club laptop?~~ No, the laptop is a different computer (2026-12-25).

**Needed for phases 2-5**

3. ~~Is it definitely the Mini and not the Mini Pro?~~ Yes, it reports `4x4MINI V010` (2026-12-25).
4. What does each of the 4 outputs feed? Which speakers, subs and amps?
5. Are there limiters or presets in the amps or speakers? Are the DSP's own limiter settings trustworthy?
6. Which user preset may Claude overwrite?

**Needed for the club**

7. Is there a sound level meter or mic calibrator?
8. Is there internet in the club? Claude needs it; a phone hotspot is enough.
9. Do you agree with the default limits in section 7? You can change them per project later.

## 12. What is verified and what is not

| Statement | Basis |
|---|---|
| OSM structure, coherence, averaging, WASAPI shared mode, LTW | Read in the source code of v1.5.2 |
| OSM's objects can be controlled at runtime | Confirmed with tests against the real OSM. **Not yet with a real measurement** |
| Values read by Claude are correct | Same as OSM's own CSV export, and a filter matches its formula within 0.05 dB (2026-12-25) |
| Noise: limits, fade-in, time limit, dead man's switch, STOP | Tested on 2026-12-25 without sound. The level of the audio data is checked. **Not yet through a real output** |
| DSP commands and value ranges | Two independent projects. **Tested on Arne's device on 2026-12-25**, with the corrections in section 6. Not tested there: limiter, test tone, presets |
| The general DSP model fits other devices | **Assumption.** The simulated DSP only tests it in part; the first real second device will show |
| DSP filters follow the usual formulas (RBJ) | Assumed by DSP4x4-Studio. **Not measured yet** |
| DSP keeps unsaved changes after power-off | **Unknown** |
| OSM can be built on this PC with Qt 5.15.2 and the VS 2022 Build Tools | Confirmed on 2026-12-24, without ASIO |
| Ready-made OSM download includes ASIO | **Not checked** |
| Safety limits | Suggested starting values, not measured |

## 13. Backlog

Not part of any phase.

### Figures to calculate in OSM

While tuning the first speaker (2026-12-26), many figures were calculated outside OSM with scripts. Decided with Arne on the same day:

- **OSM** shows everything that is useful as a curve or number while measuring, also without Claude.
- **Python** (`bridge/analysis/`, numpy and scipy) searches for best values. Existing libraries are used instead of writing the maths again.
- **No duplicates:** when OSM can do something, the bridge reads it from OSM and the Python version goes. Until then the two check each other.

Curves which OSM cannot calculate are imported with a `*` at the end of the name and a note.

**OSM can do this, use it:** quietest and loudest position (Union: Min, Max, type Power), difference of two curves (Union: Subtract, type dB), average with an EQ (Union: Apply), cutting off reflections (Windowing; not compared with `direct_sound` yet).

| # | Figure | Where | State |
|---|---|---|---|
| 1 | Curve of a DSP output as a source for calculations, also with planned changes | OSM | Built: `dsp_trace` has the points of the live measurement |
| 2 | Average of positions with matched levels | OSM | Built: Union, "match levels" |
| 3 | Spread between positions per frequency (standard deviation over 1/6 octave) | OSM | Built: Union, "Spread" |
| 4 | Correction which is justified by average and spread (section 9) | Python, `positions` | Built. Could become a curve in OSM |
| 5 | Expected against measured change, without the share of noise | Python, `check_change` | Built. In OSM possible with 1 and Union, but without removing the noise |
| 6 | Arrival times of woofer and tweeter at each position, loss at the crossover, better delay | Python, `crossover` | Built |
| 7 | Driver without DSP filters and reflections; expected sum of both | Python, part of `crossover` | For OSM: divide by a curve, and compare Windowing |
| 8 | Resonance, Q and extra resistance from a near-field measurement | Python, `closed_box` | Built, stays there |
| 9 | Disturbed moments during a measurement | Python, part of `measure` | Built. Not in OSM: its coherence shows it at that moment |
| 10 | Level without the share of noise, signal to noise ratio per band | OSM | Open, see "Tuning coherence" below |
| 11 | Suggested crossover, delay and EQ | Python | Delay and polarity of sub and top: built, `sub_top`. Crossover and EQ open |
| 12 | EQ with the filter definitions of the DSP | - | Not needed any more because of 1 |
| 13 | Average in the complex plane, repeated sweeps | OSM records, Python calculates, `measure` with `method` | Built 2026-12-27 |
| 14 | Reverberation time and room modes | Python, `reverberation` | Built 2026-12-27 |
| 15 | Sound level by half hours | OSM writes the log, Python calculates, `sound_level` | Built 2026-12-27 |
| 16 | Limiter: peak or average | Python, `limiter_test` | Built 2026-12-27. Test on the 4x4 Mini missing |

13 to 16 and `sub_top` are tested with simulated signals and through OSM's internal loop, **not in a real room yet**.

Also open: the ticks in OSM's list of traces stay on when a trace is hidden by Claude. The charts are right.

### Tuning coherence
OSM's live coherence stays as it is: it reacts quickly and stays comparable with other OSM installations. Decisions about EQ use a second coherence, calculated from the recorded mic and reference signals:

- **Frames half a window apart**, 21 of them. With FFT16 at 48 kHz this takes about 15 s per measurement. It matters most in the bass, where nothing else helps.
- **Additional averaging over 1/24 octave.** This works where that range contains several points: about 2 at 50 Hz and 8 at 200 Hz with FFT16. Below that, the frame spacing has to do the work.
- **Magnitude, phase and coherence come from the same frames.** In OSM, the average setting changes the magnitude but not the coherence, so the two can cover different time spans.
- **Magnitude from the averaged cross spectrum** (Σ R*·M / Σ |R|²) instead of the average of |M|/|R|. Noise that is unrelated to the reference then averages out, which avoids point 3.
- **Same scale as OSM: |γ|.**

Simulated for unrelated signals, 200 Hz to 8 kHz, typical value / 90 % of values below:

| Method | FFT14 | FFT15 | FFT16 | Time for FFT16 |
|---|---|---|---|---|
| OSM live | 0.27 / 0.46 | 0.37 / 0.61 | 0.53 / 0.79 | 3 s |
| Half a window apart | 0.19 / 0.34 | 0.19 / 0.34 | 0.19 / 0.34 | 15 s |
| OSM live plus 1/24 octave | 0.06 / 0.14 | 0.06 / 0.14 | 0.06 / 0.14 | 3 s |

At 10 dB SNR all three show 0.95 to 0.97. Spacing and averaging combined, and the LTW mode, are not simulated yet.

**Limits:** the delay must be set correctly first, otherwise the averaging reads too low. The mic must not move during the recording.

**Why it waits (Arne, 2026-12-25):** we assume that the test signal is much louder than the background, so OSM's own magnitude and coherence are good enough. The noise floor measurement in section 8 checks this assumption.

**Take it up again if** the SNR in a band we want to tune is below 15 dB, or repeated recordings differ although the coherence is high.

**Built on 2026-12-27** as `measure` with `method` recorded or sweep, with Hann windows overlapping by half and smoothing over 1/24 octave. The live display is unchanged. The original idea was: OSM records mic and reference, a new tool `read_quality` calculates coherence, magnitude and phase from them, and OSM can show the result as its own trace. Test: unrelated signals and signals with known SNR must give the calculated values. So far it is only simulated with white noise.
