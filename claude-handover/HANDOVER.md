# Handover: connect Open Sound Meter (OSM) to Claude

Written 2026-12-24 by a Claude chat session for the Claude Code session in this folder.

## Goal
Arne wants Claude connected directly to OSM, so that they can tune a PA together. He prefers technically deep, principle-based explanations.

## State
- This folder is a clean clone of https://github.com/arneboe/osm, `master`, 1e08de2 = tag v1.5.2 (the README still says v1.4.1). No source file was changed. Only `claude-handover/` was added; it is untracked.
- No MCP server exists yet.
- The recommendation below was proposed to Arne. He has not explicitly approved it or answered the open questions. Confirm before building.

## Recommendation
A local stdio MCP server that talks to OSM's existing remote protocol. No OSM change for version 1. Node.js is what Anthropic recommends for Claude Desktop bundles (`.mcpb`), because Claude Desktop ships with Node.

Rejected for now: MCP inside OSM (Qt 5.15 fork to maintain), GUI automation (slow, imprecise), files only (no live data).

Proposed order:
1. Read-only tools (sources, status, reduced curve). Test with real OSM on Windows.
2. Generator control with safety limits.
3. Workflow: several mic positions, average, EQ proposal, verification measurement.
4. Optional: write the EQ to the DSP or mixer. OSM only measures.

## Open questions for Arne
- Which DSP or mixer receives the EQ?
- Is OSM installed on this PC? A search of installed apps for "sound" did not find it; a portable copy would not show up.

## Safety rules (loudspeakers, hearing)
- OSM's server does not limit remote generator gain. +20 dB sent remotely ended at 0 dBFS, 12 dB louder than before. Enforce a hard ceiling and slow ramps in the bridge.
- Get Arne's OK before every generator start. Always provide a stop tool.
- `command` calls any invokable method by name. Allow only `store`, `resetAverage`, `applyAutoGain`. `destroy` works and deactivates the measurement.
- The TCP port listens on all interfaces without authentication. Trusted network only.

## Protocol
**Start:** "Server" and "Generator" are buttons in OSM's remote panel. Both are off at every OSM start.

**UDP 49007:** `hello` every second to 255.255.255.255. Other notifications (`changed`, `readyRead`, `levels`, `added`, `removed`, `generator_changed`) go to multicast 239.255.42.42. Only `hello` lists source UUIDs and the generator UUID ("disable" if generator control is off).

**TCP 49007:** one request per connection.
- Request: int32 little-endian length + plain JSON, sent in a single write.
- Response: int32 little-endian length + 4 bytes big-endian raw size + zlib data. Payload of 4 zero bytes = empty.
- JSON fields: `message`, `uuid`, `objectName`, `name`, `data`.

| message | effect |
|---|---|
| `requestChanged` | All properties. Measurement: also level, referenceLevel, peaks, `estimated` delay in samples |
| `requestData` | `ftdata` [Hz, module, magnitude linear, phase rad, coherence]; `timeData` [ms, value] |
| `update` | Writes properties in `data`. `active` and `objectName` are ignored |
| `command` | `data`: {name, argType:"float", argValue} |

Generator: same requests with objectName `GeneratorRemote` and the generator UUID.

**Enums**
- mode: 0-6 = FFT10-FFT16, 7 = LTW
- averageType: 0 off, 1 LPF, 2 FIFO (`average` = depth)
- inputFilter: 0 Z, 1 A, 2 C, 3 Notch, 4 BP100, 5 LP200
- window: 0 Rectangular, 1 Hann, 2 Hamming, 3 FlatTop, 4 BlackmanHarris, 5 HFT223D, 6 Exponential
- generator type: 0 pink, 1 white, 2 sine, 3 sweep, 4 music noise, 5 burst, 6 MLS+, 7 brown, 8 sine burst
- filter type: 0/1 Butterworth LPF/HPF, 2/3 Linkwitz-Riley LPF/HPF, 4/5 Bessel LPF/HPF, 6 APF, 7 Peak, 8 HighShelf, 9 LowShelf, 10 Notch, 11 BPF

**Pitfalls**
- FFT14 is about 1.5 MB of JSON. Smooth and band-average in the bridge before returning anything to Claude.
- `estimated` is random without a reference signal. Check reference level and coherence first.
- NaN/inf arrive as null.
- Not possible remotely: add sources, open files, (de)activate, choose generator output channels, list audio devices, edit filters inside an equalizer, read the target curve.

**EQ proposals:** write a file like `eq-example.osm`; Arne opens it with OSM's Open menu and it is added to the session. `mode` must match the measurement to combine both. A full session file replaces the session instead.

## Tested and not tested
Tested on Linux with v1.5.2 built from this commit and a simulated interface (10 ms delay, +8 dB at 125 Hz, -6 dB at 2.5 kHz, 0.5 gain):
- Delay found: exactly 480 samples. Both EQ errors visible at the right frequencies.
- Generator on/off, delay and averaging set, trace stored and renamed.
- Equalizer file loaded through the autosave path, which uses the same load function as Open; curve correct.
- 25 s of continuous polling, and 25 s with random FFT mode changes: no crash. `requestData` reads without the data lock, so a rare race is still possible.

Not tested: Windows (UDP broadcast/multicast on the same PC, firewall), real audio hardware, ASIO, the actual Open menu.

Not read in the source: chart rendering, ASIO and CoreAudio plugins.

## Files here
- `osmclient.py`: minimal Python client, reference for the framing.
- `measure_demo_sim_only.py`: full measurement run. Starts the generator, so it needs `--sim`. **Never use it with a real PA.**
- `sim-audio.patch`: TEST ONLY, Linux only. Replaces the ALSA plugin with the simulated PA; `OSM_TEST_SERVER=1` turns on server and generator control. Apply it in a separate clone, not here.
- `settings-sim.sosm`: copy to `~/.local/share/OpenSoundMeter/settings.sosm` for the simulation (sets generator channels).
- `eq-example.osm`: example equalizer file.

Simulation on Ubuntu 24.04: install the Qt 5.15 dev and QML packages plus libasound2-dev, apply the patch, `qmake OpenSoundMeter.pro CONFIG+=debug CONFIG-=release && make`, then `OSM_TEST_SERVER=1 LIBGL_ALWAYS_SOFTWARE=1 xvfb-run ./OpenSoundMeter`.
