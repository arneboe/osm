# Open Sound Meter with Claude

Fork of Open Sound Meter (Qt 5.15, C++, QML). The goal: Arne runs OSM on a laptop in a club, talks to Claude, and Claude measures and tunes the PA. Arne moves the mic and watches in OSM.

**Read `claude-handover/PLAN.md` before you work on this.** It holds the decisions, the safety rules, the measuring procedure, the current state and the next step. `claude-handover/HANDOVER.md` is older; where they differ, the plan is right.

## Rules from Arne
- No arming and no confirmations, neither for noise nor for DSP changes. **The only exception: never change the limiter in the real DSP unless Arne explicitly allows it.** Recalling a preset, copying a channel or restoring a backup can also change the limiter.
- No limits for EQ boost and cut. High pass and low pass limits of the speakers start unset: ask Arne or take them from the datasheet before changing these filters.
- Explain the reason behind a statement, not only the result, and do sanity checks on measured data.

- **This repository is public.** Never commit credentials, tokens, logins, e-mail addresses, control.json, OSM settings or recordings of chats. Before every commit, check all new files. **No binaries either**: only source code, each computer builds it itself.

## In the club
- On a new computer: `build.cmd`, then `Start OSM.cmd`. The `osm` MCP server (`.mcp.json`) only reaches OSM on the same computer.
- Select the ASIO driver of the interface for generator and measurement. Make sure the interface is not the default output of Windows, otherwise other programs can play into the PA.
- Before the first noise, ask which amps and speakers are connected if you don't know it.
- Arne usually writes from the chat panel in OSM (Ctrl+J), where he sees this chat through Remote Control. Keep answers readable in a narrow column.

## Development
- `build.cmd` does everything after a clone or a `git pull`: it checks the tools and says what to install, builds OSM into `app/` and installs the packages of the bridge. OSM has to be closed for that, which also ends a chat running inside OSM. Changes in `bridge/src/` work without a build, after a restart of the chat.
- DSP: `src/dsp/controller.h` holds the rules for Claude, `device.h` is the interface for drivers, `mini4x4.cpp` the driver of the 4x4 Mini. The driver has a fixed list of commands. **Do not add commands from the documentation without checking them**: one that is described as reading loads a preset, with its limiter.
- Layout: `src/dsp/` and `qml/dsp/` DSP and its window; `src/control/` control interface, limits, noise and chat in OSM; `qml/claude/` its windows; `bridge/` MCP server and chat host in TypeScript.
- Tests, in `bridge/` after `npm install` (without the options of build.cmd): `npm run check`, `npm test`, `npm run test:chat` (real Claude in small chats), `npm run test:osm` with `OSM_EXE` set (makes no sound). They never touch a real DSP: with `OSM_DATA_FOLDER` set, OSM only connects to one if `OSM_DSP=mini` is set too.
- Never play sound through a real output for a test without telling Arne first.
