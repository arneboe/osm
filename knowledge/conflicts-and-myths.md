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
| **Haas: extra delay for delay speakers** | +10 to 15 ms [G04](sources.md#g04) [R02](sources.md#r02) [K03](sources.md#k03) | None at all, 10 ms make a comb down to 50 Hz [K01](sources.md#k01) [K02](sources.md#k02). Level first [B01](sources.md#b01) | Club: 0 to 5 ms |
| **Aim of a top** | Middle of its area [B01](sources.md#b01) | Last row [K01](sources.md#k01) [K02](sources.md#k02) [K03](sources.md#k03) | Height matters far more than the aim. As high as possible, then the last third. [Table](placement-and-room.md#4-tops) |
| **Two tops left and right** | Both towards the middle of the back wall, so that the level holds in the middle [K03](sources.md#k03) | Outwards, little overlap [K01](sources.md#k01) [K02](sources.md#k02) | Overlap gives level in the middle and combs beside it. Club: only as much overlap as the middle needs |
| **Amp power** | About twice the continuous power of the speaker [K03](sources.md#k03) | Larger is fine, if the limiter is right | With a DSP: larger amp plus limiter. Without a limiter: [K03](sources.md#k03) |
| **Too much low-mid** | Turn down the woofer amp | EQ, the level stays [K01](sources.md#k01) [K02](sources.md#k02) | EQ. The level would move the crossover |
| **Wall gain in the bass** | +3 dB per surface [K03](sources.md#k03) | +6 dB per surface | Both, for different situations: [table](basics.md#6-rooms) |
| **Level of each way at the crossover** | -3 dB each [K03](sources.md#k03) | -6 dB each | -6 dB if both arrive in phase, -3 dB if they are 90° apart. [Table](crossovers.md#5-which-type) |
| **Resolution of the ear** | ⅓ octave [K03](sources.md#k03) | about ⅙ octave [K01](sources.md#k01) | Decide tone with ⅓ to ⅙, look with 1/24 |
| **High pass of the sub** | 18 dB/oct is best [K03](sources.md#k03) | 24 dB/oct [G05](sources.md#g05) | 24 for vented boxes. The difference in phase is part of the alignment anyway |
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
| "Both amps are at 0 dB, so they are equal" | The knob shows less than maximum, not the gain. Two models can differ by 6 dB and more [K02](sources.md#k02) |
| "The amp is turned down, so it can't overload the speaker" | It reaches full power as before, with more input |
| "Equal curve left and right, so it sounds equal" | Not if different EQs were needed for it. The phase differs [K03](sources.md#k03) |
| "When it is loud, the ear needs more bass" | The opposite, by ISO 226. More bass in a club is taste |
| "A polarity tester shows if the speakers are right" | Reliable for cables only [K01](sources.md#k01) [K02](sources.md#k02) |
| "Damping the room makes it better" | Thin material only takes the highs. The bass remains, and the balance gets worse [N20](sources.md#n20) |

## Mistakes in the books

So that nobody copies them later. All recalculated.

| Source | Says | Correct |
|---|---|---|
| [K01](sources.md#k01) | From 80 to 100 dB, 30 Hz changes only about 3 dB against 1 kHz for the ear | By ISO 226 already 4.7 dB from 80 to 90, together probably around 9 |
| [K05](sources.md#k05) | Loud systems need a dip at 2.6 kHz because of the ear | ISO 226 shows 0.3 dB. The dip may have other good reasons ([EQ](eq-and-targets.md#what-the-sources-aim-for)) |
| [K02](sources.md#k02) | Fills with 60° angle: spacing = distance to the first row | 1.15 times the distance |
| [K03](sources.md#k03) | Standing waves begin where a whole wavelength fits between the walls | Half a wavelength is enough: f = 343 / (2·L) |
| [K03](sources.md#k03) | The position of the speaker has no influence on room modes | None on their frequency, a lot on how strongly they are driven |
| [K03](sources.md#k03) | Average (RMS) is 1.414 times the peak | The other way round, for a sine |
| [K03](sources.md#k03) | Twisted speaker cable has more inductance | Less |
| [K03](sources.md#k03) | Adapters that remove the protective earth against hum | Never. Dangerous |

## How to judge a new claim

1. Does it follow from the table in [basics.md](basics.md)? Then calculate it.
2. Was it measured? Where, how many places, what else was changed?
3. Does the author sell something that solves the problem?
4. Under which conditions? Stadium advice is often wrong for 100 m², for example measuring at 30 m or 60 m depth.
5. **Can we test it here in 10 minutes?** Then test it and write down the result.
