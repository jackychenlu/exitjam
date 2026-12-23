// Runs the model against published numbers. Used by "exitjam check" and by the tests.
import { CELL } from './layout.js'
import { PRESETS, corridor } from './presets.js'
import { createSim } from './sim.js'

// Liddle, Seyfried et al. (2009), arXiv:0911.4350: flow through a 2 m long bottleneck,
// up to 250 people, flow taken over the first 150. They report J = 1.9 b people per second.
export function bottleneckFlow(width, seeds = [1, 2, 3, 4, 5, 6]) {
  const flows = seeds.map((seed) => {
    const sim = createSim(PRESETS.bottleneck.make(width), { people: 250, seed })
    sim.run(600)
    const t = [...sim.leftAt].filter((v) => v >= 0).sort((a, b) => a - b)
    return 125 / (t[149] - t[24])
  })
  const mean = flows.reduce((a, b) => a + b, 0) / flows.length
  return { width, perMetre: mean / width, low: Math.min(...flows) / width, high: Math.max(...flows) / width, reference: 1.9 }
}

// RiMEA test 1: one person, 1.33 m/s, 40 m corridor 2 m wide. The guideline accepts 26 to 34 s.
export function rimea1() {
  const l = corridor(40, 2)
  const sim = createSim(l, { people: 1, speedMean: 1.33, speedSpread: 0 })
  const startX = sim.x[0]
  sim.run(120)
  const walked = l.w * CELL - CELL - startX
  // Time over exactly 40 m, from the walking speed reached.
  return { seconds: Math.round(((sim.leftAt[0] * 40) / walked) * 10) / 10, low: 26, high: 34 }
}

// No one may end up inside a wall. Runs a preset and counts people found in wall cells.
export function insideWalls(preset = 'concert', people = 3000) {
  const l = PRESETS[preset].make()
  const sim = createSim(l, { people })
  let worst = 0
  while (!sim.done) {
    sim.step()
    if (sim.steps % 10) continue
    let n = 0
    for (let i = 0; i < sim.N; i++) {
      if (sim.state[i] > 1) continue
      const c = Math.floor(sim.y[i] / CELL) * l.w + Math.floor(sim.x[i] / CELL)
      if (l.cells[c] === 1) n++
    }
    worst = Math.max(worst, n)
  }
  return { worst, out: sim.out, placed: sim.placed }
}

export function speed(preset = 'hall4', people = 10000, seconds = 60) {
  const sim = createSim(PRESETS[preset].make(), { people })
  const t0 = performance.now()
  sim.run(seconds)
  const ms = performance.now() - t0
  return { people: sim.placed, simulated: seconds, wall: ms / 1000, msPerStep: ms / sim.steps, timesRealTime: seconds / (ms / 1000) }
}
