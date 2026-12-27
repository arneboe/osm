# Where the sources disagree, and what is a myth

**Read this when** two recommendations contradict each other, or someone states something with great certainty.

## Conflicts

| Question | View A | View B | Our decision |
|---|---|---|---|
| **Distance between subs** | ≤ 1/3 λ [R05](sources.md#r05) | ≤ 2/3 λ [N17](sources.md#n17) | Both right: A couples in all directions, B avoids strong side lobes. Club: A |
| **Rear sub in a cardioid array** | Start with +6 dB [R02](sources.md#r02) | No level difference [R04](sources.md#r04) | Equally loud **at the place behind the array**. The mic decides |
| **Two subs with one behind the other** | End-fire possible with several variants [B05](sources.md#b05) | Never with two, better inline gradient [O10](sources.md#o10) | Gradient. End-fire with two only cancels at one frequency (Physics) |
| **Power alley: one sub off?** | Common advice | Both on is more even in 5 of 6 rooms [N18](sources.md#n18) | Leave both on, move them together |
| **Subs in the corner** | Loudest | Most uneven | Only if level is missing. Otherwise middle of the front |
| **Sub at the wall or away from it** | Directly at it | At least 2.2 m away [R06](sources.md#r06) | Both good, the range in between is bad. Club: at the wall |
| **Where to align sub and top** | 50 to 100 % of the depth [V01](sources.md#v01) | Where both are equally loud [W09](sources.md#w09), at the mixing position | Dance floor, several places. Best worst case |
| **In which place with L/R subs** | On the middle line | In the first dip off center [W09](sources.md#w09) | Not on the middle line, but where people stand |
| **Mic height** | On the floor (time) | Head height (tone) | Depends on the question, see [measuring.md](measuring.md) |
| **Number of positions** | 1 is enough with experience [O09](sources.md#o09) | 8 [P01](sources.md#p01) [N23](sources.md#n23) | EQ: 5 to 8. O09 means one **microphone**, not one position |
| **Averaging in time** | Magnitudes | Complex [V05](sources.md#v05) | Magnitudes for tone, complex for time |
| **Smoothing** | Little, 1/24 to 1/48 [O08](sources.md#o08) | More, for tone | Both, one after the other |
| **Time or EQ first?** | Time first [O09](sources.md#o09) | EQ first [B13](sources.md#b13) | EQ of the parts → time → EQ of the whole |
| **Target curve** | Flat [P04](sources.md#p04) | Tilted, up to +12 dB [E01](sources.md#e01) | Club: tilted, because nobody mixes. Start at +6 dB |
| **One target curve for all?** | Yes, for consistency | No, one per model [N24](sources.md#n24) | Ears decide, keep own reference curves |
| **More bass** | Raise the sub gain | Low shelf over everything [G05](sources.md#g05) [V06](sources.md#v06) | Shelf, because it leaves crossover and alignment alone |
| **Haas: extra delay for delay speakers** | +10 to 15 ms [G04](sources.md#g04) [R02](sources.md#r02) | Level first, otherwise people only turn it up [B01](sources.md#b01) | Club: 0 to 5 ms |
| **High pass on fills** | 150 to 400 Hz [W07](sources.md#w07) | Not needed, main system dominates [B13](sources.md#b13) | Measure below 300 Hz with the fill muted |
| **Linkwitz-Riley 24** | Always | Not blindly [N14](sources.md#n14) | As an **acoustic** target yes |
| **Slope in the bass** | 48 dB/oct makes alignment easy | Rings audibly [G08](sources.md#g08) | 24 |
| **Tuning a club** | Like any other system | Tone and movement over image [O07](sources.md#o07) | Bass, sub/top and equal tone first |
| **Boundary room/modes** | 2000·√(T/V) [P07](sources.md#p07) | 3·c / smallest dimension [O02](sources.md#o02) | Be careful below 300 Hz, never trust one position below 100 Hz. [R02](sources.md#r02) uses 2100, the usual value is 2000 |
| **Limiter times** | 100 / f as attack [L01](sources.md#l01) | 2 s fixed for subs [L05](sources.md#l05) | Same order of magnitude. With one limiter: compromise in [limiters-and-level.md](limiters-and-level.md) |
| **DIN 15905-5, averaging time** | 30 minutes [R02](sources.md#r02) [P06](sources.md#p06) | 2 hours, once in [P06](sources.md#p06) | 30 minutes. Verify in the standard |

## Myths

| Claim | Correct is |
|---|---|
| "Sub and top are aligned with the tape measure" | Only if their relative phase is known. Otherwise about 2 of 3 cases are more or less right by chance [Y08](sources.md#y08) |
| "At 100 Hz it is loudest, so it's aligned" | Also true one or two cycles off. Check the range [Y01](sources.md#y01) |
| "The delay finder will do it" | Not for subs [B02](sources.md#b02) [M03](sources.md#m03) |
| "The sub has to be delayed" | Often the top, because the sub is already late |
| "The delay is the length of the horn" | Only a rough first value [A06](sources.md#a06) |
| "One perfect setting for all seats" | Impossible if sub and top are apart |
| "Bass needs distance to develop" | No. It is audible directly in front. Further away you may simply leave a cancellation |
| "Bass cannot be located, position doesn't matter" | True for location below about 80 Hz, wrong for level |
| "EQ fixes the room" | EQ changes the speaker for all seats. The reflection remains |
| "The analyzer curve must be flat" | Not in the room. Reverberation falls towards the highs [G02](sources.md#g02) |
| "Coherence is good, so the data is right" | It only shows that both signals are related. A wrong speaker, position or preset has good coherence too |
| "Quieter makes the room better" | Reflections go down by the same amount [O07](sources.md#o07). Only the comfort changes |
| "Turn up the subs, that doesn't change anything else" | It moves the crossover and the alignment [W09](sources.md#w09) |
| "Cardioid is louder" | In front it is quieter than two normal subs, especially below 40 Hz (Physics) |
| "High pass filters make the bass earlier" | Only the phase of a continuous tone. The start of the sound still comes later [Y05](sources.md#y05) |
| "White noise is better for aligning subs" (claimed in [A09](sources.md#a09)) | White noise has the least energy in the bass. Pink noise or a sweep is better |
| "Small amps can't destroy speakers" | They can when clipping |
| "Twice the power is twice as loud" | +3 dB. Twice as loud needs ten times the power |
| "A graphic EQ shows what it does" | Neighboring bands add up |
| "A calibrated mic makes a good measurement" | The position changes far more than the calibration [W09](sources.md#w09) |
| "Damping the room makes it better" | Thin material only takes the highs. The bass remains, and the balance gets worse [N20](sources.md#n20) |

## How to judge a new claim

1. Does it follow from the table in [basics.md](basics.md)? Then calculate it.
2. Was it measured? Where, how many places, what else was changed?
3. Does the author sell something that solves the problem?
4. Under which conditions? Stadium advice is often wrong for 100 m², for example measuring at 30 m or 60 m depth.
5. **Can we test it here in 10 minutes?** Then test it and write down the result.
