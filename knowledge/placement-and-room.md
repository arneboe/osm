# Placement and room

**Read this when** speakers can still be moved, or when the bass is uneven and no filter helps.

Placement is the strongest tool. A filter changes all seats equally. Moving or turning a speaker changes the **difference** between seats, which is the actual problem.

## 1. First questions

1. Where do people dance, and which areas must stay quieter (bar, entrance, lounge, neighbors)? Decide this before choosing positions [G09](sources.md#g09).
2. Is the room symmetrical? If not, left and right need different treatment [B01](sources.md#b01).
3. How long does the room ring at 63 and 125 Hz?
4. What can really be moved, hung, or turned?

## 2. What the room does

### Reverberation in the bass
**Measured** in surveys of concert halls and clubs for loud music [N20](sources.md#n20) [N21](sources.md#n21):

- A **short reverberation time in the 125 Hz octave** is the most important property of a room for amplified music. This range is loud in the music, speakers radiate it almost everywhere, and people absorb little of it (about 20 %, against about 50 % at 250 Hz).
- Good rooms: around 0.6 s at 1000 m³. Small clubs need less. Differences of 0.1 s are audible.
- **Thin absorbers make it worse:** curtains, carpet and thin foam only take the highs. The room gets dull and still booms.
- What works in the bass: 10 cm of wool with 15 to 25 cm of air behind, preferably in corners and edges, where it is 2 to 3 times as effective, or membrane absorbers.

EQ cannot shorten reverberation. **Less bass going to walls and ceiling** can improve the ratio of direct sound to reverberation: directional subs, tops aimed at people, fewer active speakers.

Turning down doesn't improve the ratio. Rooms are linear [O07](sources.md#o07). In a room that booms anyway, it helps to give the PA **less bass**, because the room supplies the rest [W09](sources.md#w09).

### Modes
- They matter when the room is small, clearly below about 100 Hz. Axial modes at 343 / (2·L): length 10 m gives 17, 34, 51 Hz and so on.
- A sub **at a wall or in a corner** drives all modes fully. In the middle between two walls it hardly drives the lowest one. The same goes for the listener: loudest at the wall, quiet in the middle of the lowest mode.
- Peaks of modes are narrow (1/6 to 1/10 octave). They can be lowered with a narrow filter **if they are there at most positions** [O02](sources.md#o02). The frequency moves by about 1 % per 5.5 °C.
- Dips can't be filled.

### Early reflections
Reflections within 50 ms that are less than about 20 dB weaker than the direct sound color it [R01](sources.md#r01). The order of measures: treat the surface, move the speaker, turn it, use a narrower horn, and EQ last.

## 3. Subs and walls

### The wall behind the sub
The sound going backwards returns from the wall and cancels where the detour is half a wavelength. **Physics**, first dip at 343 / (4·d), with d measured from the acoustic center of the sub to the wall:

| Distance to the wall | Dip |
|---|---|
| 0.5 m | 172 Hz, above the sub range |
| 0.8 m | 107 Hz |
| 1.0 m | **86 Hz** |
| 1.5 m | **57 Hz** |
| 2.0 m | **43 Hz** |
| 3.0 m | 29 Hz, below the music |

**Rule:** directly at the wall (less than 0.8 m), or more than 2.2 m away. In between lies the worst range [R06](sources.md#r06). EQ can't fix this dip.

- The acoustic center of a sub is not at the back but in front of the box, around 30 cm in one study [V04](sources.md#v04). Count from there.
- **Turning the sub to face the wall** moves the center closer to the wall and the dip up. Useful if the box can't get closer. Leave enough room for the air [N16](sources.md#n16).
- The side walls and the floor work the same way.

### Which position?

| Position | Pros | Cons | Use it when |
|---|---|---|---|
| **In the corner** | Loudest per watt, no wall dips | Drives all modes, very uneven, loud at the bar if it is there | Too few subs, bass above all |
| **At the wall, middle of the front** | Even left to right, one source, no power alley | Needs space under the DJ, more vibration at the turntables | **First choice for most small clubs** |
| **Left and right under the tops** | Easy, short distance to the tops, simple alignment | Power alley in the middle, bands of loud and quiet ([sub-arrays.md](sub-arrays.md)) | Space only there |
| **Free in the room** | - | Wall dips in the middle of the sub range | Avoid |
| **Several, spread around the room** | Evens out modes in small rooms | Arrival times differ everywhere, no clear direction, kick loses punch | Below about 60 Hz, lounge, small room |

**How to find the position:**
1. Keep 2 or 3 possible positions from the beginning. Nobody can predict 30 to 40 Hz in a real room, but you can try it in 2 to 3 hours [N05](sources.md#n05).
2. Measure 5 to 8 positions on the dance floor for each, same level.
3. Choose the position with the **smallest spread** between places, not the highest level.
4. Or swap the roles: sub in the place of a listener, walk along the possible positions with the mic. By reciprocity, the response is the same.

### Placing the sub at the wall for headroom
[K03](sources.md#k03): put the sub at the wall or into a corner, then **lower it with EQ** where it is too loud. Same level for the audience, less power, less excursion, more reserve. The opposite, a sub free in the room with a boost, costs power and does not fill dips. Limit: the corner drives all modes.

### Theory and practice of the level
A wall gives up to +6 dB, a corner up to +18 dB over free field in theory. Real walls absorb and vibrate; expect about +3 dB per surface [R02](sources.md#r02).

### Reflections as extra speakers
A wall is a mirror: a second speaker twice as far away as the wall. With this, all rules for two speakers apply to walls too [K01](sources.md#k01) [K02](sources.md#k02):

- Best if the wall is at least 6 dB off the axis. Sound that only grazes a side wall is less harmful than a hard back wall hit directly.
- Absorber on the **back wall** first, then where the first reflection hits. A curtain or 2 to 3 cm of foam works for highs only.
- An absorber some distance **off** the wall works lower: best at ¼ wavelength. 10 cm of air help from about 860 Hz, 25 cm from 340 Hz (**Physics**).
- In small rooms, position and symmetry are most of the result. Thin foam on all walls takes the highs and leaves the boom [K01](sources.md#k01).

## 4. Tops

- **High and tilted down.** The distances get more equal and the first row does not shield the last one [R02](sources.md#r02).
- **Which angle does the room need?** Divide the length of the area by its width **at half the length** (FAR, **Physics**: 1 / sin(angle / 2)) [K01](sources.md#k01):

| Length : width | Horizontal angle for one speaker |
|---|---|
| 1.2 : 1 | 120° |
| 1.4 : 1 | 90° |
| 2 : 1 | 60° |
| 2.9 : 1 | 40° |

- **Farthest against nearest listener:** up to a ratio of 2 (6 dB), one tilted speaker can make it even. Above that, the front needs its own fill [K01](sources.md#k01).
- Aim at the **middle of the area it covers**: half the depth, half of its own side [B01](sources.md#b01).
- Or at the **last row**? Books for large halls recommend it, because then the distance loss at the back is compensated by the off-axis loss in front [K01](sources.md#k01) [K02](sources.md#k02) [K03](sources.md#k03). **Physics** for our size: floor from 1.5 to 10 m, 60° vertical angle, highs, level compared with the last row:

| Speaker above the ears | Aimed at | First row | Middle |
|---|---|---|---|
| 0.7 m | last row | +13 dB | +5 dB |
| 0.7 m | middle | +14 dB | +5 dB |
| 1.2 m | last row | +8 dB | +5 dB |
| 1.2 m | middle | +10 dB | +5 dB |
| 2.0 m | last row | **0 dB** | +4 dB |
| 2.0 m | middle | +5 dB | +5 dB |

**Height decides, not the exact aim.** With 0.7 m above the ears, aiming changes almost nothing. As high as possible, then aimed at the last third. If the back wall is hard, a little lower, about two thirds of the depth [K03](sources.md#k03).
- The horn may not hit side walls and ceiling. In long narrow rooms this often means turning them inward.
- Covered width at a distance: 2 · d · tan(angle/2). For a **straight row** the usable width is smaller than the sketch with the angle suggests, because the edges are further away [B13](sources.md#b13). A 90° horn covers a width of about 1.4 times the distance on a straight line, a 60° horn about 1.0 times.
- **Highs reach far, bass goes everywhere:** a box that is narrow in the highs and wide below sounds nasal at a distance [K03](sources.md#k03). That is the box, not a reason for EQ.
- **Check:** the edge of the area at most 6 dB below the axis in the highs [W02](sources.md#w02).
- Two speakers next to each other: angle them so that they meet at -6 dB, or put them clearly apart. **Slightly apart and parallel is the worst case** [B01](sources.md#b01).
- Same model everywhere if possible. Different models have different phase and never add up over the whole range [B01](sources.md#b01).

## 5. Layouts for a small or medium club

| Layout | Pros | Cons | When |
|---|---|---|---|
| **2 tops + sub in the middle, at the DJ** | Clear direction, easiest to tune, one source of bass | Loud in front, quieter at the back | Up to about 10 m depth, people face the DJ |
| **2 tops + a delayed pair** | More even, the front can be quieter | Crossing zone, more delay work | Long rooms |
| **4 tops in the corners, aimed inwards** | Even level, surround feeling, common in clubs [G09](sources.md#g09) | Different arrival times everywhere, no clear direction. Doubled hits at the edges of large floors | Dance floor in the middle |
| **Many small ones from the ceiling, plus subs** | Quiet outside, talking possible at the bar, less noise outside | Expensive, many outputs [R08](sources.md#r08) | Sound protection, lounge |

### A club is not a theater
A well-known measurement trainer tuned a club like a theater: arrival times, image, intelligibility. With club music it sounded "sterile". He started again with other priorities, and it worked [O07](sources.md#o07). His conclusions (**Opinion**, but directly from this situation):

- People **move** through the room. No one listens from one seat.
- **The same tone everywhere** matters more than exact times between crossing speakers.
- Slight changes while walking between opposite speakers feel like movement and are not a fault.
- Somewhat fewer mids make talking possible.

**Inference:** put time into bass, sub to top, and equal tone. Don't put it into comb filters between opposite tops.

## 6. The DJ

- The DJ hears the PA late: 6 m are 17.5 ms. A **monitor close by that is clearly louder than the PA** at the DJ's place is necessary, otherwise mixing by ear gets difficult [R02](sources.md#r02).
- No subs under turntables without decoupling. Test for feedback with the needle on a stopped record, at show level.

## 7. Neighbors

- Bass is the problem, and mostly structure-borne sound: decouple subs from floor and wall.
- Directional subs reduce airborne sound backwards, but not vibrations of the floor.
- Limits are set at the neighbor and by authorities ([limiters-and-level.md](limiters-and-level.md)). A fixed limiter set together with a measurement at the neighbor is the usual solution [R02](sources.md#r02).
- For new installations and building work: an acoustics consultant. That is not an area for trying out [N21](sources.md#n21).
