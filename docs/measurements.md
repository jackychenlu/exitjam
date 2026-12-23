# Measurements

All numbers were taken on 2026-12-23 in a cloud Linux container with Node 22, one CPU core per run. Run `npm run check` to repeat the comparisons. Your numbers for speed will differ.

**None of this makes exitjam a validated evacuation model.** It shows how far the model is from three published numbers, nothing more.

## Against published measurements

| Check | exitjam | Published |
| :-- | :-- | :-- |
| One person walks a 40 m corridor at 1.33 m/s (RiMEA test 1) | 30.2 s | 26 to 34 s accepted |
| Flow through a 2 m long bottleneck, 1.0 m wide | 1.59 per metre per second | 1.9 |
| same, 1.2 m wide | 1.81 | 1.9 |
| same, 1.6 m wide | 1.66 | 1.9 |
| same, 2.0 m wide | 1.87 | 1.9 |
| same, 2.5 m wide | 1.90 | 1.9 |
| People found inside a wall, concert venue with 3000 people | 0 at every check | 0 |

Bottleneck rows are the mean of 6 crowds of 250 people. Flow is counted between the 25th and the 150th person out, as in the experiment, which took the first 150. The spread between crowds was about ±0.05.

**The bottleneck numbers are not an independent check.** The one setting that matters most, how close people let themselves follow the person ahead (`timeGap`, 0.4 s), was tuned until these numbers came near 1.9. RiMEA test 1 and the wall check were not tuned for.

Sources:
- Liddle, Seyfried, Klingsch, Rupprecht, Schadschneider, Winkens (2009), *An Experimental Study of Pedestrian Congestions: Influence of Bottleneck Width and Length*, [arXiv:0911.4350](https://arxiv.org/abs/0911.4350). Widths 0.9 to 2.5 m, up to 250 people, flow close to 1.9 × width per second.
- RiMEA guideline, test 1, as reported in [TraffGo's RiMEA test report](https://www.traffgo-ht.com/downloads/pedestrians/downloads/RiMEA%20Testbericht%20PedGo.pdf).

## Doors in a thin wall

A door that is just a gap in a wall 0.25 m thick lets more people through than the 2 m long bottleneck above: about **2.6 people per metre per second** in exitjam. Liddle and colleagues found short bottlenecks faster too, by about 0.5 people per second, but 2.6 is above what they measured. So exitjam is probably optimistic about plain doors, and venues empty faster in it than they would.

## Ten thousand people

The two hall presets, 90 × 56 m, 10,000 people standing about 2.2 per square metre, everyone walking to the nearest door.

| Venue | All out | Half out | 95% out | Slowest door | Run time |
| :-- | :-- | :-- | :-- | :-- | :-- |
| Hall, 4 doors | 11:02 | 3:26 | 10:07 | door 2 (1.75 m), jammed 10:50 | 48 s, 13.7 × real time |
| Hall, 6 doors | 5:56 | 2:15 | 5:01 | door 3 (1.75 m), jammed 5:43 | 37 s, 9.6 × real time |
| Hall, 4 doors, people switch to a less crowded door | 8:01 | 3:25 | 6:55 | door 2, jammed 7:39 | 43 s, 11.2 × real time |
| Concert with a stage | 9:43 | 3:32 | 8:05 | door 3 (2 m), jammed 9:31 | 57 s, 10.3 × real time |

The first minute is the slowest part to compute, because everyone is moving: 5.2 times real time for one venue. The page runs two venues at once, so expect about half of that in a browser, if the browser is as fast as Node. **The page's speed in real browsers has not been measured.**

In the 4-door hall, a third of the crowd stands nearest to each small side door, and those two doors take twice as long as the two big ones. That is what nearest-door walking gives, and it is the kind of answer exitjam is for: which door is the problem.

## What "jammed" means here

A door is jammed while the people within 3 m of it, on the side that leads to it, stand at 3 or more per square metre, for at least 5 seconds in a row. The page lets you change the 3. These numbers were chosen to be easy to explain. They come from no standard.
