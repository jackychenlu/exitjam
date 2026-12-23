import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EXIT, START, WALL, blank, border, rect } from '../src/layout.js'
import { PRESETS } from '../src/presets.js'
import { createSim, weidmann } from '../src/sim.js'
import { bottleneckFlow, insideWalls, rimea1 } from '../src/check.js'

test('Weidmann curve: free at low density, stopped at 5.4', () => {
  assert.equal(weidmann(0.3), 1)
  assert.equal(weidmann(5.4), 0)
  assert.ok(Math.abs(weidmann(2) - 0.453) < 0.01)
})

test('same seed, same run', () => {
  const a = createSim(PRESETS.hall4.make(), { people: 400, seed: 7 }).run(40).report()
  const b = createSim(PRESETS.hall4.make(), { people: 400, seed: 7 }).run(40).report()
  const c = createSim(PRESETS.hall4.make(), { people: 400, seed: 8 }).run(40).report()
  assert.deepEqual(a, b)
  assert.notDeepEqual(a, c)
})

test('everybody leaves a small room, and counts add up', () => {
  const l = blank(40, 24)
  border(l)
  rect(l, 2, 2, 20, 20, START)
  rect(l, 39, 10, 39, 13, EXIT)
  const r = createSim(l, { people: 12, seed: 1 }).run(120).report()
  assert.equal(r.placed, 12)
  assert.equal(r.out, 12)
  assert.ok(r.allOut)
  assert.equal(r.doors.reduce((a, d) => a + d.out, 0), 12)
})

test('a start area too small says how many fit', () => {
  const l = blank(20, 12)
  border(l)
  rect(l, 2, 2, 5, 5, START) // one square metre
  rect(l, 19, 4, 19, 7, EXIT)
  const r = createSim(l, { people: 50 }).report()
  assert.ok(r.placed < 50 && r.placed > 0, String(r.placed))
})

test('people with no way out are counted, not waited for', () => {
  const l = blank(20, 12)
  border(l)
  rect(l, 2, 2, 6, 6, START)
  rect(l, 1, 8, 18, 8, WALL) // cuts the room in two; the exit is in the other half
  rect(l, 19, 10, 19, 10, EXIT)
  const sim = createSim(l, { people: 10 }).run(30)
  const r = sim.report()
  assert.equal(r.noWay, r.placed)
  assert.equal(r.out, 0)
  assert.ok(sim.done)
})

test('the nearest door gets more people', () => {
  // One door near the crowd, one far away.
  const l = blank(80, 20)
  border(l)
  rect(l, 2, 2, 20, 17, START)
  rect(l, 0, 8, 0, 11, EXIT)
  rect(l, 79, 8, 79, 11, EXIT)
  const r = createSim(l, { people: 200 }).run().report()
  assert.ok(r.doors[0].out > 0.8 * r.placed, JSON.stringify(r.doors))
})

test('a narrow door jams before a wide one', () => {
  const l = blank(120, 40)
  border(l)
  rect(l, 30, 2, 90, 37, START)
  rect(l, 0, 18, 0, 21, EXIT) // 1 m
  rect(l, 119, 12, 119, 27, EXIT) // 4 m
  const r = createSim(l, { people: 2000 }).run().report()
  assert.ok(r.allOut)
  const narrow = r.doors.find((d) => d.width === 1), wide = r.doors.find((d) => d.width === 4)
  assert.equal(r.longestJam.door, narrow.name)
  assert.ok(narrow.jammedFor > 2 * wide.jammedFor, JSON.stringify(r.doors))
  assert.ok(narrow.lastOut > wide.lastOut)
})

test('avoiding queues spreads people over the doors', () => {
  const l = blank(100, 30)
  border(l)
  rect(l, 2, 2, 40, 27, START)
  rect(l, 0, 13, 0, 16, EXIT)
  rect(l, 99, 13, 99, 16, EXIT)
  const plain = createSim(l, { people: 1500 }).run().report()
  const smart = createSim(l, { people: 1500, avoidQueues: true }).run().report()
  assert.ok(smart.doors[1].out > plain.doors[1].out + 50, `${plain.doors[1].out} -> ${smart.doors[1].out}`)
  assert.ok(smart.t100 < plain.t100, `${plain.t100} -> ${smart.t100}`)
})

test('RiMEA test 1: one person walks 40 m in 26 to 34 s', () => {
  const r = rimea1()
  assert.ok(r.seconds >= 26 && r.seconds <= 34, String(r.seconds))
})

test('bottleneck flow is near the 1.9 per metre per second measured by Liddle and Seyfried', () => {
  for (const b of [1.2, 2.5]) {
    const f = bottleneckFlow(b, [1, 2])
    assert.ok(f.perMetre > 1.4 && f.perMetre < 2.3, `${b} m: ${f.perMetre}`)
  }
})

test('nobody ends up inside a wall', () => {
  const r = insideWalls('concert', 1500)
  assert.equal(r.worst, 0)
  assert.equal(r.out, r.placed)
})

test('heat map remembers the worst crowding', () => {
  const sim = createSim(PRESETS.bottleneck.make(1), {}).run(60)
  const peak = Math.max(...sim.grid.peak)
  assert.ok(peak > 3, String(peak))
  assert.ok(Math.max(...sim.grid.crowdedTime) > 10)
})
