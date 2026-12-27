# More than one zone: fills, delay lines, four corners

**Read this when** more speakers than the main pair play the same signal.

## 1. The principle

1. **Main system first.** It covers the most people.
2. Measure in the other zone what the main system **already** delivers there.
3. The additional speaker only adds what is missing [W09](sources.md#w09). Usually highs and mids, almost never bass.
4. **Level first, then time.** Set the time at the place where both are equally loud ("the seam"). Everywhere else one of them dominates anyway [W03](sources.md#w03) [W09](sources.md#w09).
5. EQ the additional one so that main plus fill sound like the main system alone in its best place.

### The seam moves
Two boxes 6 m apart, people 4 m in front of them (**Physics**):

| One box quieter by | Seam: distance from the middle, towards the **quieter** box | Path difference there |
|---|---|---|
| 0 dB | 0 m | 0 ms |
| 3 dB | 1.5 m | 5 ms |
| 6 dB | 4.7 m, already past the quieter box | 13 ms |

- McCarthy calls it the difference between "power center" and "time center": **the delay belongs where both are equally loud, not at the geometric middle** [K02](sources.md#k02). So search the seam with the mic first, by muting them in turns.
- After every change of level, the seam is somewhere else. Set the delay again.
- **The seam is for the delay only. Never EQ there** [K01](sources.md#k01).
- The quieter box gets the delay if its sound arrives first there.

### Which position for which job
[K01](sources.md#k01), and it saves a lot of walking:

| Position | Job | Never use it for |
|---|---|---|
| **Middle of the area** of one speaker | EQ, level | - |
| **Edge** of its area | Angle: at most 6 dB below the middle in the highs | EQ |
| **Seam** | Delay | EQ, level |
| **Mirrored place** on the other side | Check: must be equal | Tuning again from the beginning |

### Order with several speakers
1. Pairs that stand together, first.
2. Then the one that throws furthest, then the closer ones.
3. **Aim for:** main plus fill in the middle of the area looks like the main speaker alone. If the total is clearly different, the fill is too loud or too late.
4. One delay for several fills? Take the seam where most people stand.
5. **EQ on one of two equally loud speakers does only half of it:** a cut of 6 dB on one lowers the sum by 2.5 dB. On a speaker that is 12 dB quieter, less than 1 dB (**Physics**). So change both, or the louder one.
6. Don't thin out the main speaker because the fill zone has too much bass. Everybody else would pay for it.

## 2. Setting the delay

| Case | How |
|---|---|
| Two similar speakers with highs | Peak of the impulse response at the seam. Exact to 0.1 ms |
| No analyzer | Difference in distance / 343, plus differences in latency |
| Speaker with sub range | The phase, as in [sub-top-alignment.md](sub-top-alignment.md) |

**Then add something on top, or not?**

| Approach | Pros | Cons |
|---|---|---|
| **Exact** (0 ms), the only right one for McCarthy [K01](sources.md#k01) [K02](sources.md#k02) | Best addition at the seam, fewest combs. The picture stays fairly stable: behind the seam the delay speaker is ahead in time, but the main one is louder in level | The nearer speaker attracts attention as soon as you get closer |
| **+2 to 3 ms** | Practical compromise, tolerant to movement [W04](sources.md#w04) | |
| **+10 to 15 ms** (Haas) | Sound seems to come from the main system, even if the delay is a few dB louder [G04](sources.md#g04) [R02](sources.md#r02) | Combs, echo with percussive sounds from about 25 to 30 ms. Tempts people to turn up the delay |

McCarthy warns that the Haas effect is applied too simply: **first the right level**, and time only for fine-tuning. Adding ms often ends with somebody turning up the delay [B01](sources.md#b01). Speech and theater need the direction, a dance floor hardly does.

The reason against extra time, in numbers (**Physics**): where both are equally loud, 1 ms of error makes the first dip at 500 Hz, 5 ms at 100 Hz, **10 ms at 50 Hz**. So 10 ms extra put a comb over the whole range, and only the level difference hides it. The other camp accepts this for the direction [K03](sources.md#k03).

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
- **Level from the geometry** (**Physics**): at the seam, main speaker 2 times as far away as the delay speaker: set it 6 dB lower. 3 times: 9.5 dB. 4 times: 12 dB. 8 times: 18 dB. A larger ratio means less noise running backwards, but a shorter area that profits.
- **Usable area:** where the time error stays within about ±5 ms. If main and delay speaker point in the same direction, this is long. At an angle above 30° it shrinks quickly, at 90° hardly anything is left [K01](sources.md#k01) [K02](sources.md#k02).
- **Is it needed at all?** Compare the **coherence** with and without it, not only the curve. The level may look the same while the clarity is completely different [K02](sources.md#k02).
- Delay at the seam. In a room 12 m deep with the second pair at 7 m, about 20 ms.
- No bass from behind, or it runs back to the front and muddies there [W09](sources.md#w09).

## 5. Four tops in the corners

There is no detailed instruction in the sources, only the statement that it is common in clubs [G09](sources.md#g09). So this section is **Inference**, from the basics:

- **What the books say about speakers facing each other:** it is the most uneven arrangement of all, and only works close to each box, up to about half the way to the point where the axes cross [K01](sources.md#k01) [K02](sources.md#k02). For even mids and highs, the level of each box should therefore only reach its own quarter: rather quiet, rather steeply tilted down.
- **EQ each of them alone, with the others muted.** In the sum there is nothing that EQ could improve.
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

## 8. Several equal speakers in a row along a wall

For a long bar or a wide, shallow floor. Boxes next to each other, distance S, all facing straight ahead [K01](sources.md#k01), checked with a model (**Physics**, highs):

| Horizontal angle | Even from | to | Example S = 4 m |
|---|---|---|---|
| 60° | 1.0 · S | 2.0 · S | 4 to 8 m |
| 90° | 0.7 · S | 1.4 · S | 2.8 to 5.7 m |
| 120° | 0.6 · S | 1.15 · S | 2.3 to 4.6 m |

- **Closer:** holes between the boxes. At 0.5 · S and 60° the middle between two boxes is about 14 dB quieter.
- **Further away:** the level is even, but three and more boxes are equally loud: combs.
- So choose S from the depth: `S = distance of the last row / FAR`, FAR = 1 / sin(angle / 2).
- Turning them slightly **outwards** makes the good range longer, inwards shorter.
- Exact opposite for subs: there the boxes should couple ([sub-arrays.md](sub-arrays.md)).

## 9. Check at the end

- [ ] Mute every zone once: does something get missing exactly where it should? **If nobody misses it, leave it off.** In one example, two of three boxes were unplugged, and it sounded better [K01](sources.md#k01)
- [ ] Walk from one zone to the next with music: no jump in tone or level
- [ ] Clap or a dry snare: no double hit anywhere where people stand
- [ ] Bass is the same, whether the fills are on or off
