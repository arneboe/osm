# More than one zone: fills, delay lines, four corners

**Read this when** more speakers than the main pair play the same signal.

## 1. The principle

1. **Main system first.** It covers the most people.
2. Measure in the other zone what the main system **already** delivers there.
3. The additional speaker only adds what is missing [W09](sources.md#w09). Usually highs and mids, almost never bass.
4. **Level first, then time.** Set the time at the place where both are equally loud ("the seam"). Everywhere else one of them dominates anyway [W03](sources.md#w03) [W09](sources.md#w09).
5. EQ the additional one so that main plus fill sound like the main system alone in its best place.

## 2. Setting the delay

| Case | How |
|---|---|
| Two similar speakers with highs | Peak of the impulse response at the seam. Exact to 0.1 ms |
| No analyzer | Difference in distance / 343, plus differences in latency |
| Speaker with sub range | The phase, as in [sub-top-alignment.md](sub-top-alignment.md) |

**Then add something on top, or not?**

| Approach | Pros | Cons |
|---|---|---|
| **Exact** (0 ms) | Best addition at the seam, fewest combs | The nearer speaker attracts attention as soon as you get closer |
| **+2 to 3 ms** | Practical compromise, tolerant to movement [W04](sources.md#w04) | |
| **+10 to 15 ms** (Haas) | Sound seems to come from the main system, even if the delay is a few dB louder [G04](sources.md#g04) [R02](sources.md#r02) | Combs, echo with percussive sounds from about 25 to 30 ms. Tempts people to turn up the delay |

McCarthy warns that the Haas effect is applied too simply: **first the right level**, and time only for fine-tuning. Adding ms often ends with somebody turning up the delay [B01](sources.md#b01). Speech and theater need the direction, a dance floor hardly does.

**Inference for clubs:** exact plus 0 to 5 ms. For kick and percussion a clear attack matters more than direction.

## 3. Fills

For the area in front that the tops don't reach.

- High pass at 150 to 400 Hz, where the main system is loud enough itself. The bass comes from the subs.
- Alternative view: leave the low end in if the main system is much louder there anyway; it does no harm and saves work [B13](sources.md#b13). Decide with a measurement: if muting the fill makes no difference below 300 Hz, the high pass only protects the speaker.
- Small horns close to people often have more level above 10 kHz than the tops further away. Lower it, otherwise it hisses [B13](sources.md#b13) [W09](sources.md#w09).
- Don't waste time on places where nobody stands later, or where people will stand in front of the speaker [W09](sources.md#w09).

## 4. Delayed pair at the back

- Position: where the front pair has lost about 6 dB or the highs.
- Aim it away from the front pair, never towards it.
- Level: the total should be the same as in front, **not louder**.
- Delay at the seam. In a room 12 m deep with the second pair at 7 m, about 20 ms.
- No bass from behind, or it runs back to the front and muddies there [W09](sources.md#w09).

## 5. Four tops in the corners

There is no detailed instruction in the sources, only the statement that it is common in clubs [G09](sources.md#g09). So this section is **Inference**, from the basics:

- In the middle everything arrives together. Towards one corner, the opposite speaker comes later: with a 10 m diagonal difference by up to 29 ms. That is close to an audible echo for percussive sounds.
- **The nearer speaker must be louder by 6 to 10 dB.** With point sources this happens by itself close to the corner. In the middle nothing is louder, and there it combs, moving with the listener.

| Variant | Setting | When |
|---|---|---|
| **All at the same time** | No delay | Symmetrical floor, people everywhere, DJ anywhere. **Start here** |
| **Front pair leads** | Rear pair delayed by the distance front to back, 3 to 6 dB quieter | People face the DJ |
| **Only two play loud** | Rear pair as a fill for highs | Small room, neighbors |

- **Subs at one place only.** Four subs in four corners play against each other.
- Align the subs to the tops next to them. For the others it can't be right at the same time. This is one more reason for a low crossover (80 to 90 Hz).
- **Measure every top alone** on its quarter, make the four equal. After that only the total tone.
- Combing between opposite speakers can't be tuned away. Don't use EQ on it. In a club it is less bad than it looks ([placement-and-room.md](placement-and-room.md#a-club-is-not-a-theater)).

## 6. Bar, lounge, entrance

- Own output with own level. It should be possible to talk: less level, somewhat fewer mids at 1 to 4 kHz.
- Delay to the dance floor, if it can be heard there. Otherwise it sounds like an echo.
- High pass at 100 to 150 Hz. The bass from the dance floor arrives anyway.

## 7. DJ monitor

- Not delayed, as close as possible, clearly louder than the PA at this place.
- Own volume control for the DJ, behind a limiter.
- Delaying the PA to the monitor makes it worse. The DJ mixes by the monitor and headphones.

## 8. Check at the end

- [ ] Mute every zone once: does something get missing exactly where it should?
- [ ] Walk from one zone to the next with music: no jump in tone or level
- [ ] Clap or a dry snare: no double hit anywhere where people stand
- [ ] Bass is the same, whether the fills are on or off
