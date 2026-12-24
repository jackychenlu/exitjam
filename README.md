# exitjam

[繁體中文](README.zh-TW.md)

Draw a venue, send in ten thousand people, and see which door jams first. Draw a second plan beside it and watch both empty with the same crowd.

> **Illustrative only.** exitjam is a simple model that has not been validated against real evacuations. Do not use it for fire safety, evacuation or venue safety design, or as evidence that a place is safe. Ask a qualified fire engineer, and use a validated tool, for that.

![Two halls with 10,000 people each. The hall with four doors takes 11 minutes to empty, the one with six doors 6 minutes.](docs/hall4-vs-hall6.gif)

## Try it

Download [`exitjam.html`](exitjam.html) and open it in a browser. There is nothing to install and nothing is sent anywhere.

1. Each side starts with a plan. Pick another under **Load**, or draw: choose **Wall**, **Exit**, **Where people stand** or **Empty floor** and drag on the plan. One square is 0.25 m. Exits snap to the outside wall.
   - **Shape** switches between freehand, straight lines and boxes. **Undo** and Ctrl+Z take back up to 60 steps.
   - **New empty plan** starts over in the size you type, up to 200 m.
   - **Trace a floor plan** puts a picture of yours under the grid to draw over. Crop it to the building and type its real width first. The picture stays on your computer: links, files and clips leave it out.
2. Set how many people go on each side. 10,000 is the default.
3. Press **Start**. People take the colour of the crowding around them, from pale yellow at 1 per square metre to dark purple above 5.
4. When both are out, the page shows where it was worst at any moment, which door jammed first, which stayed jammed longest, and which plan emptied sooner.
5. **Save a clip (GIF)** saves what you watched, ending on the heat map. **Copy link** puts both plans and the settings in the address, so nothing is stored on a server.

There is also a command line, if you clone the repository and have Node 20.11 or newer:

```sh
node bin/exitjam.js compare hall4 hall6
node bin/exitjam.js run examples/small-shop.txt
node bin/exitjam.js clip hall4 hall6 -o clip.gif
node bin/exitjam.js check        # compare the model with published measurements
```

Plans are plain text files, one character per square. See [docs/venue-format.md](docs/venue-format.md).

## What the model does

Every person is a disc 0.4 m across. Every 0.1 s, each one:

1. turns toward the exit that is nearest on foot, around walls;
2. leans away from people and walls that are very close;
3. walks at their own free speed (1.34 m/s on average), slower if someone is right ahead, and stops if there is no room;
4. is pushed back out if they overlap someone or a wall.

This follows the idea of the collision-free speed model by Tordeux, Chraibi and Seyfried, simplified. With "some people switch to a less crowded door", crowded floor counts as longer every 2 seconds, so people can change their mind.

## How close is it?

| Check | exitjam | Published |
| :-- | :-- | :-- |
| One person walks a 40 m corridor at 1.33 m/s (RiMEA test 1) | 30.2 s | 26 to 34 s |
| Flow through a 2 m long bottleneck, 1.0 to 2.5 m wide | 1.59 to 1.90 per metre per second | 1.9 ([Liddle, Seyfried et al. 2009](https://arxiv.org/abs/0911.4350)) |
| Plain door in a thin wall | about 2.6 per metre per second | above what was measured |

The bottleneck numbers are not an independent check: one setting was tuned to get near them. Plain doors are probably too fast, so venues may empty sooner here than in reality. Details and the 10,000-person runs are in [docs/measurements.md](docs/measurements.md).

On the computer used for these notes, one venue with 10,000 people ran 5 times faster than real time in its busiest first minute and about 10 to 14 times faster over a whole run.

## What it cannot do

- One floor only. No stairs, ramps, lifts or different levels.
- Everyone starts walking at once, knows the way, and heads for the nearest door. There is no smoke, fire, panic, groups, wheelchairs, children, staff or signs.
- Doors are always open and have no width limit beyond their drawn size. Widths snap to 0.25 m.
- "Jammed" means 3 or more people per square metre within 3 m of a door for 5 seconds. That rule was chosen to be easy to explain, not taken from a standard.
- Densities above 5 per square metre mean the model is packed as tight as it allows. It does not predict crushing or injuries.
- Very large venues, more than about 20,000 people or longer than 200 m, have not been tried.

**What nobody has tried.** No person has used the page by hand yet. The tests run the page in jsdom, which has no layout and no real canvas, so its look and its speed in Chrome, Firefox, Safari and on phones have not been checked. The clips and pictures in this README were made by the command line, which draws the same pixels as the page.

## Working on it

```sh
npm install
npm test          # 41 tests
npm run build     # writes exitjam.html
npm run dev       # the page at http://localhost:8080
npm run check     # the comparisons above, about 2 minutes
```

The model is in `src/sim.js`, the drawing in `src/render.js`, the page in `src/page.js`. None of them use outside libraries. The GIF writer and the pixel font are in this repository too.

## Similar tools

- [JuPedSim](https://github.com/PedestrianDynamics/jupedsim), a Python and C++ library from Forschungszentrum Jülich with several crowd models. Prefer it, or a commercial tool, for real studies.
- [Menge](https://github.com/MengeCrowdSim/Menge), a C++ crowd simulation framework from the University of North Carolina.
- [Vadere](https://www.vadere.org), an open source pedestrian simulator from Munich University of Applied Sciences.

exitjam is smaller than all of these. Its only aim is a quick picture in a browser.

## Credits

Code, plans and pictures are original. The speed rule follows Tordeux, Chraibi and Seyfried, *Collision-free speed model for pedestrian dynamics* (2016). The bottleneck numbers come from Liddle and colleagues (2009). The speed and density curve used for "switch to a less crowded door" is Weidmann's (1993).

MIT licence.
