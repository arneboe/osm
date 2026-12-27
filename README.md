# Open Sound Meter with Claude

This is an experimental fork of [Open Sound Meter](https://opensoundmeter.com/) (OSM) 1.5.2, the measurement software for tuning sound systems by Pavel Smokotnin. It lets you measure and tune a PA together with Claude: you talk to Claude, move the mic and watch in OSM, while Claude measures, sets the DSP and explains what it does. OSM can also control the DSP itself, and that part works without Claude.

![OSM with five measurements, their average, and the chat with Claude](claude-handover/images/overview.png)

*All pictures here show made-up curves, a simulated DSP and an example chat, not a real speaker.*

This page describes what the fork adds. Everything else works as in the original.

**Contents**

1. [Getting started](#1-getting-started)
2. [How the parts work together](#2-how-the-parts-work-together)
3. [Chat with Claude](#3-chat-with-claude)
4. [Noise and the STOP button](#4-noise-and-the-stop-button)
5. [The popup: when Claude has to ask](#5-the-popup-when-claude-has-to-ask)
6. [Settings for Claude](#6-settings-for-claude)
7. [The DSP window](#7-the-dsp-window)
8. [New curves and calculations](#8-new-curves-and-calculations)
9. [Audio devices](#9-audio-devices)
10. [What Claude can do](#10-what-claude-can-do)
11. [Known gaps](#11-known-gaps)

## 1. Getting started

This has only been built and used on Windows.

1. Clone the repository and start `build.cmd`. If a tool is missing, it shows the command to install it. It builds OSM into the folder `app` and prepares the programs Claude needs. Close OSM first when you build again after a `git pull`.
2. Start OSM with `Start OSM.cmd`.
3. For Claude, install Claude Code or its VS Code extension and log in. Then either open the chat inside OSM or start Claude Code in the folder of the repository. It finds OSM through `.mcp.json`.

The new functions are in the menu **View**:

| Function | Shortcut |
|---|---|
| Chat with Claude | Ctrl+J |
| DSP window | Ctrl+Shift+D |
| Settings for Claude | Ctrl+, |

OSM also no longer shows the "About" window at every start.

## 2. How the parts work together

```
 You <--> Claude <--> bridge <--> OSM ----> audio interface
                         |         |
                         |         +--USB--> DSP
                         |
                         +--> Python (numpy, scipy)
```

- **OSM** measures, plays the noise and controls the DSP. It also enforces all limits, so they hold whatever Claude tries.
- **The bridge** (folder `bridge`) is a small program that translates between Claude and OSM. It is an MCP server, the usual way to give Claude new tools.
- **Python** (folder `bridge/analysis`) does the larger calculations.

**Who can connect:** OSM only accepts connections from the same computer. A program also needs a random key, which OSM creates anew whenever it opens the connection and stores in your user folder. This keeps the network out, but not a program that already runs under your user account.

## 3. Chat with Claude

<img src="claude-handover/images/chat-panel.png" width="300" alt="Chat panel with a question of Claude">

The panel on the right shows a Claude Code chat about this repository. You can continue an earlier chat or start a new one with the list at the top.

- **Enter** sends, **Shift+Enter** starts a new line. You can also write while Claude is working.
- **Grey lines** show the steps Claude takes. Several steps share one line; click it to see them all.
- **Questions** appear above the input field. When Claude Code needs permission, for example to run a command, you can answer with Allow, Always or Deny. The tools for OSM are already permitted, so they do not ask here. Their safety questions come in the [popup](#5-the-popup-when-claude-has-to-ask).
- **Stop** (or Esc) interrupts Claude. It does not stop the noise; that has its own button.

If a chat is open in VS Code and you type `/rc` there (Remote Control), the panel shows its live page on claude.ai. You can then write in both places. This needs one login in the panel, and you can turn it off in the settings.

The chat runs inside OSM. Closing OSM ends what Claude is doing, but the chat is kept.

## 4. Noise and the STOP button

<img src="claude-handover/images/stop-button.png" width="200" alt="STOP button and running noise in the side bar">

Claude can start the generator itself. While Claude is connected, the side bar has a red **STOP** button. It turns the generator off at once, whoever started it. Below it you see the signal, the present level and the remaining seconds.

In the picture the level is still rising: Claude asked for -30 dBFS, and the noise is at -36 dBFS.

Noise started by Claude follows extra rules:

- **It fades in.** It starts at -50 dBFS and rises by 4 dB per second, so you have time to react if something is wrong.
- **It ends by itself.** Every start has a time limit.
- **It stops when the connection is gone.** Without a sign of life from the bridge for 5 seconds, OSM fades it out.
- **It goes silent if OSM hangs.** If the window of OSM does not respond for 3 seconds, the audio part goes silent on its own.
- **It never moves to another output.** If the selected device is missing, the noise does not start.

These rules do not apply when you use the generator yourself. The start level, speed and time limit can be changed in the [settings](#6-settings-for-claude).

> **Keep a physical way to mute the PA within reach.** It is the only stop that works in every case, for example when Windows freezes.

## 5. The popup: when Claude has to ask

Claude may change almost everything without asking. For a few things that can damage a speaker or lose your settings, OSM asks you first:

![Popup with old and new values, the reason, and the buttons Allow and Don't allow](claude-handover/images/approval.png)

It asks before Claude does one of these:

| Area | What needs your permission |
|---|---|
| Limiter | Any change |
| Crossover | Going beyond the limit you entered for the speaker. If no limit is entered: turning a high pass or low pass off, or letting more through |
| Speaker limits | Changing a limit that is already set, or setting one to "no limit" |
| Noise | More level, a longer time or another signal than the limits allow |
| Noise limits | Any change |
| Projects | Loading a project or starting a new one, if that changes the noise limits or the speaker limits |
| Test tone of the DSP | Turning it on or changing it. OSM's noise limits do not apply to it. Turning it off is free |
| Presets | Overwriting one of your presets, or recalling one whose content OSM does not know |

- The popup shows old and new values and Claude's reason. Your permission is only valid for exactly these values.
- If you refuse or do not answer within 5 minutes, nothing changes.
- It stays in front but never takes the keyboard. **Allow** only works after 0.7 seconds. This way you cannot allow something by accident while typing or clicking.
- The bridge has no command to answer the popup.

This also covers detours: if undoing a change or recalling a preset would change a limiter, OSM asks as well.

**EQ boosts and cuts have no limit besides what the DSP can do** (12 dB up or down per band with the 4x4 Mini). Your own changes in the DSP window are never questioned.

## 6. Settings for Claude

### Claude

![Settings page Claude with the list of actions](claude-handover/images/settings-claude.png)

- **Claude may connect** turns the whole connection on or off.
- **Show chats which are open in VS Code live** is described in [section 3](#3-chat-with-claude).
- **What Claude did** lists every action with its time. Refused or failed ones are red. Reading data is not listed.

### Limits

![Settings page Limits for the noise](claude-handover/images/settings-limits.png)

These limits only concern noise started by Claude. They are saved in the project file, because they depend on the venue and the speakers. A project without them gets the default values you see here.

**Highest level at the mic is not checked yet.** It would need a mic with calibrated level.

If you save the project with the original OSM, the limits are lost, because it does not know them.

## 7. The DSP window

The window works with the DSP **4x4 Mini** from the brand "the t.racks", connected by USB. A **simulated DSP** is also built in. It is smaller (2 inputs, 3 outputs, 4 presets) and exists only in memory, so you can try the window without a device. You choose the device on the page Presets.

Only one program can use the DSP at a time, so close the software of the manufacturer first.

After every change, OSM reads the DSP again. The window therefore shows what is really set. The device only knows certain steps; for example, 100 Hz becomes 99.3 Hz.

### Output

![Page of an output with curve, crossover and EQ](claude-handover/images/dsp-output.png)

The list on the left shows level and mute (**M**) of all channels. Click a channel to open it.

- **Curve:** the calculated response of crossover, EQ and gain. The thin lines are the other outputs.
- **Points 1 to 7:** the EQ bands. Drag a point to change frequency and gain, turn the mouse wheel to change Q, and double-click to switch the band off or on.
- **Channel:** name, gain, delay in milliseconds or meters, polarity, mute, and the inputs that feed this output.
- **Crossover:** type and frequency of high pass and low pass. `LR-24` means Linkwitz-Riley with 24 dB per octave, `BW` is Butterworth, `BL` is Bessel.
- **Limit for Claude:** how low the high pass and how high the low pass may go before Claude has to ask. Enter a frequency, or `none` for no limit. Next to it is room for the speaker model and the source of the limit. All of this is saved in the project.
- **EQ and limiter:** the same bands as numbers, and further down the limiter.

The calculated curve was checked against a real 4x4 Mini. At nearly all tested points it is within 0.15 dB. The largest difference was 0.5 dB, at frequencies which the high pass already lowers by 24 dB or more.

### Input

![Page of an input with gain, polarity, mute and gate](claude-handover/images/dsp-input.png)

Name, gain, polarity, mute and the noise gate.

### Ideas of Claude

![Green bar with an idea of Claude and dashed curve](claude-handover/images/dsp-idea.png)

Claude can show a change without making it. The planned curve is dashed green, next to the present one. **Apply** sets it, **Dismiss** removes it.

### Changes

![List of changes with time, author, reason and values](claude-handover/images/dsp-changes.png)

Every change since the connection, with old and new values, who made it, and the reason Claude gave.

- **Undo** takes back only this change.
- **Back to before** also takes back everything that came later.

Changes that were made outside OSM appear as "Device". Switching to another device clears the list.

### Presets and backups

![Page with presets, device and backups](claude-handover/images/dsp-presets.png)

- **Store** saves the current settings in the DSP. To overwrite a preset, hold the button, so that it does not happen by accident.
- **Recall** loads a preset. Look at the output levels before you do this with the amps on: a preset can contain other gains, filters and mutes.
- **For Claude** marks the one preset Claude may overwrite without asking. Without it, Claude can only use free ones.
- **Backups** are files on your computer. OSM makes one when it connects to a DSP whose settings differ from the last backup. You can also make one yourself. **Restore** writes it back.

The 4x4 Mini cannot show the content of a preset without loading it. OSM therefore only knows presets it has stored or recalled since the connection.

### Other DSPs

The window and the tools of Claude only know a general model with inputs, outputs, filters and presets. Another DSP needs its own driver in `src/dsp`. So far there is only the one for the 4x4 Mini, so nobody has tested yet how well the model fits a second real device.

## 8. New curves and calculations

### The curve of the DSP in the charts

![Average, DSP curve and the calculated result in one chart](claude-handover/images/dsp-in-charts.png)

**Show curve in the charts** on the page of an output adds its calculated curve to the list of traces. It follows later changes in the DSP.

You can combine it with a measurement. In the picture:

- white: average of the measurements, made with the DSP flat
- yellow: high pass and EQ of the DSP
- green: both together, which is the result to expect

To get the green curve, add a math source, choose **Apply**, and select the measurement and the DSP curve. If the measurement already contains the DSP settings, this would count them twice.

Math sources need curves with the same points. The DSP curve takes them from the first live measurement in the list. If OSM reports a different window size, set that measurement to the same mode as the stored one and add the DSP curve again.

### Match levels

![Average of five positions with match levels](claude-handover/images/match-levels.png)

A new option of math sources for Average, Min and Max, with the types dB and Power.

At a mic position close to the speaker, everything is louder. In a normal average this position would count more. **Match levels** first brings all sources to the level of the first one, measured between 300 Hz and 3 kHz. The average then shows the shape of the response and not the distance of the mic.

### Spread

![Spread between five positions](claude-handover/images/spread.png)

A new operation of math sources. It shows how much the sources differ from each other, in dB. More exactly: the standard deviation of their levels, each averaged over 1/6 octave, after matching the levels.

This helps you decide whether an EQ makes sense:

- **Small spread:** all positions show the same. It probably comes from the speaker, so an EQ helps everywhere.
- **Large spread:** each position is different. That is mostly the room, and an EQ that helps at one position makes another worse.

In the picture, the positions differ by up to 5 dB between 60 and 300 Hz, but hardly above 1 kHz.

## 9. Audio devices

- **ASIO** works if `build.cmd` could load the SDK from Steinberg. If your interface has an ASIO driver, use it: the signal does not pass through the mixer of Windows, and the delay stayed the same at every start in our test.
- **Effects of Windows are bypassed** for normal Windows devices. Windows 11 can run noise suppression on inputs, which lowered pink noise by about 80 dB in our test. Some drivers do not allow the bypass. If OSM shows almost no level but Windows does, turn off the audio enhancements in Windows.
- **Missing devices are remembered.** If the interface is not connected when you open a project, OSM keeps its name and selects it as soon as it appears.
- **A crash is fixed** that could happen when a Windows input was closed.

> Make sure the interface to the PA is not the default output of Windows. Otherwise every program can play into the PA.

## 10. What Claude can do

You do not need to know these tools, you can simply say what you want. The table shows what is possible.

| Area | Tools | What for |
|---|---|---|
| Control OSM | `osm_status`, `osm_describe`, `osm_get`, `osm_set`, `osm_invoke`, `osm_devices` | Nearly everything you can do in OSM: devices, measurements, traces, math sources, charts, projects. Before Claude deletes traces or opens another project, the bridge saves the current one |
| See | `osm_image` | A picture of the window, one chart, the settings or the DSP window |
| Read data | `read_curve`, `read_impulse` | Exact numbers instead of reading them from a picture |
| Evaluate | `analyze`, `compare` | Peaks, dips and reflections; difference and sum of two curves |
| Noise | `noise_start`, `noise_stop` | See [section 4](#4-noise-and-the-stop-button) |
| DSP | `dsp_state`, `dsp_describe`, `dsp_apply`, `dsp_propose`, `dsp_history`, `dsp_revert`, `dsp_preset`, `dsp_curve`, `dsp_trace`, `dsp_speaker`, `dsp_device` | Everything in the DSP window |
| Measure | `measure`, `show_traces` | See below |
| Tune | `positions`, `check_change`, `crossover`, `sub_top`, `closed_box` | See below |
| Room and level | `reverberation`, `sound_level`, `limiter_test` | See below |

### `measure`: one complete measurement

1. Mutes all DSP outputs that should not be heard.
2. Refuses to start if the high pass of the speaker is lower than its limit.
3. Plays pink noise and takes several readings. It stops if the mic hears nothing or is almost overloaded.
4. Stores the trace with OSM's own Store and writes the DSP settings into its notes.
5. Stops the noise and sets the mutes as they were.

It compares the readings and reports the ones that stand out, for example because somebody was talking. If the stored one is affected, it stores again.

For noisy rooms and for the bass, Claude can also **record** mic and reference, with pink noise or with repeated sweeps. Background noise then averages out instead of making quiet ranges look too loud. The mic also hears people, so such a recording is only possible while the noise is running, stays in memory and is deleted after the calculation.

### Tools for tuning

- **`positions`** combines several mic positions and calculates which correction is justified. The more the positions differ, the smaller it gets.
- **`check_change`** checks whether a change in the DSP did what it should. It compares two measurements with the calculated filter and removes the share of background noise. If they do not match, something is wrong: another output, a moved mic or a wrong assumption.
- **`crossover`** finds out when woofer and tweeter arrive at each position and how much level is lost between them. It can try other delays for all positions at once. It is not meant for subwoofers, because it has to cut off the reflections of the room, and nothing below about 500 Hz is left then.
- **`sub_top`** does this for subwoofer and top, with the room. From measurements at several places it finds the delay and polarity whose worst place is best, warns about settings that are a whole cycle off, and checks the calculation against a measurement of both.
- **`closed_box`** calculates resonance and Q of a woofer in a closed box from a measurement right in front of the cone. With the data of the driver it also shows extra resistance, for example from a bad contact.

### Tools for room and level

- **`reverberation`** calculates the reverberation time per octave and shows which bass notes ring longer than others (room modes).
- **`sound_level`** lets OSM write a log of the sound level, one line per second and no sound. Claude evaluates it by half hours as in DIN 15905-5 and says how loud the rest of the current half hour may be. The mic has to be level-calibrated, and it does not replace an official measurement.
- **`limiter_test`** finds out whether a limiter reacts to the average or to the peak. It needs a cable from the DSP back into the interface, and no amp on this output.

## 11. Known gaps

- The level at the mic is not limited yet (see [Limits](#limits)).
- If Claude hides a stored trace, its tick in the list stays on. The chart is right.
- If you change the DSP during a measurement, the measurement is not discarded.
- Two presets cannot be compared in the window.
- `measure`, `show_traces` and `closed_box` are tested with a simulated DSP or stored data, but not yet in a complete run with real speakers.
- Recording, `sub_top`, `reverberation`, `sound_level` and `limiter_test` are only tested with simulated rooms, speakers and limiters.
- The whole system has not been used in a club yet.

More background, the measuring procedure and the open points are in [PLAN.md](claude-handover/PLAN.md). The license is that of the original, see [LICENSE](LICENSE).
