# Troubleshooting

**Read this when** something sounds or measures strangely. Always test the simple causes first: cable, mute, polarity, preset, then position, then DSP values, EQ last.

A good question at each step: **which single test excludes half of the causes?** [N23](sources.md#n23)

## Something sounds wrong

| Symptom | Likely causes, most common first | Test | Remedy |
|---|---|---|---|
| **Kick has no pressure** | Polarity or delay of the sub; standing in a cancellation; cardioid; high pass too high | Invert the sub: better? Take 3 steps to the side: better? | [Alignment](sub-top-alignment.md), [position](placement-and-room.md) |
| **Bass booms** | Sub too loud; crossover too high; mode; long reverberation at 125 Hz | Turn the sub down 3 dB. Sweep: one note or all? | Level, narrow cut if everywhere, room |
| **Bass only at the wall or in corners** | Modes | Compare positions on the floor | Move the sub |
| **Loud in the middle, nothing next to it** | Subs left and right | Mute one side | [Move together](sub-arrays.md#2-left-and-right) |
| **Hole between sub and top** | Delay, polarity; gap in the crossover | Both alone, then together | [Alignment](sub-top-alignment.md), [crossover](crossovers.md) |
| **Harsh** | Too much 2 to 4 kHz; limiter or clipping; distorting source | Quieter: gone? Then distortion | EQ or level |
| **Dull at the back** | Off axis; people in front; too far | Hold the mic higher | Aim, height, delay speaker |
| **Dull everywhere** | Tweeter broken or muted, wrong preset | Every speaker alone, close by | Repair |
| **Different left and right** | Cable, gain, room | Swap the signals: does it move along? | Moves: signal path. Stays: speaker or room |
| **Echo, double hits** | Missing delay in a zone; back wall | Mute zones one by one | [Zones](zones-and-delays.md), absorber |
| **Whoosh while walking** | Two speakers with the same signal | Mute one | Angle, level. Often acceptable |
| **DJ complains about late sound** | Monitor too quiet | Monitor louder | [DJ monitor](zones-and-delays.md#7-dj-monitor) |
| **Feedback at the turntable** | Sub vibrates the table | Needle on a stopped record | Decouple, move, high pass |
| **Pumping** | Release too short, limiter constantly active | Watch the display | Level, [times](limiters-and-level.md#3-times) |
| **Humming** | Ground loop, unbalanced cable | Unplug inputs one by one | DI box, balanced cable. **Never remove the protective earth.** [More](signal-path.md#7-hum-and-interference) |
| **Buzz only in the tweeters** | Their amp or its cable | Unplug the input of this amp | Cable, amp |
| **Distorted at any volume of the PA** | DJ mixer or source clips | Look at the channel lights, turn the channel down | [Gain structure](signal-path.md#5-gain-structure) |
| **Hiss without music** | Too much gain behind the source | Turn down the amps, not the mixer | [Gain structure](signal-path.md#5-gain-structure) |
| **Nasal far away, fine in front** | Horn reaches further than the woofer in the mids | Compare front and back at equal level | Speaker at the back, other box. Not EQ |
| **Good at first, bad later in the evening** | Louder; hot coils; ears; people | Compare the level with the beginning | Level |

## Something measures wrong

| Symptom | Likely causes | Test |
|---|---|---|
| **No signal, or coherence low everywhere** | Reference missing or swapped, wrong input, phantom power, mute | Look at both input meters |
| **Coherence low in the highs only** | Analyzer delay wrong; mic off axis | Set the delay again |
| **Coherence low in the bass** | Too quiet, too short; noise; reverberation | Louder. Still low: room |
| **Delay doesn't fit the distance** | Reflection found; forgotten delay in the DSP; Windows audio instead of ASIO | Distance / 343 + known latency |
| **Delay changes with each start** | WASAPI without cable reference | ASIO, reference by cable |
| **Second measurement differs** | Mic moved; people; noise; limiter | Repeat immediately |
| **Regular dips at equal distances** | Comb: reflection or second speaker | First dip f: detour = 343 / (2·f) |
| **One deep dip, coherence also dips** | Cancellation at this place | Mic 1 m further |
| **Same dip everywhere** | Crossover woofer/tweeter, polarity | Close by and on axis |
| **EQ has too little effect** | Wrong output; another speaker is louder there; noise | Mute all others |
| **EQ has no effect** | Bypass, wrong preset, wrong channel | `dsp_state` |
| **Exactly 6 dB missing, phase the same** | One wire of a balanced cable is open | Other cable |
| **EQ on one of two speakers does only half** | Normal, the other one still plays | Mute the other one |
| **Average is flat, but it sounds wrong** | Peaks and dips cancel in the average | Single curves on top of each other |
| **+3 dB gives less than +3 dB** | Limiter, power compression | Quieter |
| **Phase of the sub is chaos** | Reflections, too quiet, too far | On the floor, closer, average |
| **Sum lower than each alone** | Polarity, delay | Phase difference at the crossover |
| **Calculated sum ≠ measured sum** | Analyzer delay changed in between; something else was on | Repeat all three without touching the delay |
| **Bass suddenly +6 dB** | Mic on the floor or at the wall | Expected |

## A microphone feeds back

For the DJ's or a singer's mic [K03](sources.md#k03):

1. Mic close to the mouth, away from the speakers and behind them. **Half the distance to the mouth gives 6 dB more**, more than any EQ.
2. Mute mics nobody uses. Each doubling of open mics costs 3 dB.
3. High pass at 80 to 100 Hz on the mic channel, never on the whole system.
4. Only then EQ, **on the mic channel**: raise slowly until it rings, cut this frequency by 3 dB, repeat. Stop when several ring at once. Usually 3 to 10 dB can be gained.
5. Then turn down by 6 to 10 dB. Just below feedback it already sounds hollow and ringing.

The frequency moves with the temperature, so very narrow filters don't hold all evening. Quietly at first: feedback is a sine, the most dangerous signal for tweeters.

## Calculating with a dip

- **Frequency → place.** A dip at f comes from a detour of 343 / (2·f) meters. 57 Hz: 3 m, so a wall 1.5 m behind the sub.
- **Floor reflection:** detour = √((hs + hm)² + d²) - √((hs - hm)² + d²). Speaker 2 m, mic 1.7 m, distance 6 m: 1.04 m, dip at 165 Hz.
- Then test it: move mic or box, calculate the new frequency, measure. If it matches, the cause is found.

## If nothing helps

1. Write down what is **known** and what is only **assumed** [N23](sources.md#n23).
2. Back to the last state that worked (`dsp_history`, `dsp_revert`).
3. One speaker, one cable, one source. Add parts until the fault returns.
4. Test the measuring system itself: loop cable instead of speaker and mic must give a flat line.
