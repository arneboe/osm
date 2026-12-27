# Knowledge base: measuring and tuning a PA

What experienced system engineers, manufacturers and measurement people recommend, collected from about 100 articles, manuals, podcasts, videos and forum threads and nine books and papers, and checked against the physics. Written for two readers: a person standing in the club, and an AI assistant that measures and sets the DSP.

It is about **methods**: what to do, why it works, what it costs, and when to choose something else. The rules of this project (limits, popups, noise) are in [CLAUDE.md](../CLAUDE.md) and the [plan](../claude-handover/PLAN.md). Where this folder and the plan disagree, the plan wins.

## Which file for which question

| Question | File |
|---|---|
| In which order do I do everything? I only have 15 minutes? | [workflows.md](workflows.md) |
| Something sounds or measures wrong, what is it? | [troubleshooting.md](troubleshooting.md) |
| Can I trust this measurement? Where does the mic go? How many positions? | [measuring.md](measuring.md) |
| Where do subs and tops go? What does the room do? | [placement-and-room.md](placement-and-room.md) |
| Several subs: mono, left/right, cardioid, end-fire, line | [sub-arrays.md](sub-arrays.md) |
| Delay and polarity between sub and top | [sub-top-alignment.md](sub-top-alignment.md) |
| Fills, delay speakers, several zones, speakers in four corners | [zones-and-delays.md](zones-and-delays.md) |
| What to EQ, what not, which target curve | [eq-and-targets.md](eq-and-targets.md) |
| Crossover frequency, slope, filter type | [crossovers.md](crossovers.md) |
| Is everything wired and set right? Hum, polarity, gain, cables, a damaged speaker | [signal-path.md](signal-path.md) |
| Limiters, and how loud a club may be | [limiters-and-level.md](limiters-and-level.md) |
| Music, test signals and listening | [listening.md](listening.md) |
| The sources contradict each other, who is right? | [conflicts-and-myths.md](conflicts-and-myths.md) |
| Why does it add up or cancel? Formulas | [basics.md](basics.md) |
| How to do it with OSM, the bridge and the 4x4 Mini | [our-tools.md](our-tools.md) |
| What does this word mean (also German) | [glossary.md](glossary.md) |
| Where is this from | [sources.md](sources.md) |

## The whole thing in ten sentences

1. Tuning makes the sound **the same everywhere**. Whether it is good is a separate decision, made by ear with the target curve [B12](sources.md#b12) [N27](sources.md#n27).
2. Position and angle first, then level, then delay, EQ last. EQ cannot repair what placement broke, because it changes all seats at once [B13](sources.md#b13) [N23](sources.md#n23) [O07](sources.md#o07).
3. Check that everything works and is wired correctly before the first tuning measurement. Most "acoustic" problems are cabling, polarity or a forgotten setting [N06](sources.md#n06) [W09](sources.md#w09).
4. Measure each speaker alone, then in pairs, then all together.
5. Two sources only matter to each other where they are about equally loud (within 10 dB). Align them there [W09](sources.md#w09) [R05](sources.md#r05).
6. Up to 60° of phase difference costs at most about 1 dB. That is good enough [V01](sources.md#v01).
7. One mic position is never enough for EQ. About eight, spread irregularly over the area, are [P01](sources.md#p01).
8. Correct only what all positions share, with few and broad filters [O08](sources.md#o08) [V05](sources.md#v05).
9. Never boost a dip that comes from a cancellation. The reflection gets louder too, only the amplifier gets hotter [O02](sources.md#o02).
10. If a measurement says something else than your ears, find out why before you change anything.

## How sure is a statement?

Statements are marked where it matters:

| Mark | Meaning |
|---|---|
| **Physics** | Follows from acoustics or was calculated. Numbers marked like this were recalculated for this folder |
| **Measured** | Somebody measured it and published how |
| **Practice** | Several experienced people report the same independently |
| **Opinion** | One source, or a matter of taste |
| **Inference** | Our own conclusion for a club, not found in a source. Test it |

IDs in brackets such as [V01](sources.md#v01) lead to [sources.md](sources.md).

## For AI assistants

- Read this file, [our-tools.md](our-tools.md) and the one file for the task. You don't need all of them.
- **Say which kind of knowledge you use:** measured here, calculated, or taken from this folder. A number from this folder is a starting value, never a measurement of this system.
- **State the expected result before each measurement.** A result that differs by more than the tolerance is a finding, not noise. Look for the cause first [B13](sources.md#b13) [W09](sources.md#w09).
- Before you suggest a change, check it against the "Don't use it when" part of the method.
- The methods do not replace the safety rules: announce noise, never work around a refused popup, take high pass limits from the datasheet or from Arne.
- If you learn something in the club that contradicts this folder, add it to the file with date and conditions, marked **Measured**. This repository is public: no names, addresses, photos or venue details.

All calculations use a speed of sound of 343 m/s (20 °C), which is 2.9 ms per meter. At 30 °C it is 349 m/s.
