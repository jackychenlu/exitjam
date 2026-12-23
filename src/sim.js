// The crowd model. No DOM here, so the page, the command and the tests all run the same code.
//
// Each person is a disc 0.4 m across that wants to reach the nearest exit along the floor.
// Every step of 0.1 s:
//   1. Each person looks at the walking distance map and turns toward lower distance.
//   2. They slow down when it is crowded around them, following Weidmann's speed and density curve.
//   3. Everyone moves, then overlapping people and people pressing into walls are pushed apart.
//   4. Anyone standing on an exit cell has left.
// It is a small, simple model chosen to run ten thousand people in a browser. It is not a
// validated evacuation model. See docs/measurements.md for what it was compared with.

import { CELL, EXIT, START, WALL, doors as findDoors } from './layout.js'

export const RADIUS = 0.2
export const DT = 0.1
const HC = 0.5 // side of a crowding cell, in metres
const SQRT2 = Math.SQRT2

export const DEFAULTS = {
  people: 10000, seed: 1, avoidQueues: false, jamDensity: 3, jamSeconds: 5, jamReach: 3,
  speedMean: 1.34, speedSpread: 0.26, maxTime: 1800, reaction: 0, push: 0.5, timeGap: 0.4, ease: 0.2, repel: 8, repelRange: 0.1, wallRepel: 2,
}

export function rng(seed) {
  let a = seed >>> 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Weidmann (1993): walking speed as a share of free speed at a given density in people per square metre.
export function weidmann(rho) {
  if (rho <= 0.5) return 1
  if (rho >= 5.4) return 0
  return 1 - Math.exp(-1.913 * (1 / rho - 1 / 5.4))
}

class Heap {
  constructor(n) { this.k = new Float64Array(n); this.v = new Int32Array(n); this.n = 0 }
  push(key, val) {
    let i = this.n++
    const k = this.k, v = this.v
    while (i > 0) {
      const p = (i - 1) >> 1
      if (k[p] <= key) break
      k[i] = k[p]; v[i] = v[p]; i = p
    }
    k[i] = key; v[i] = val
  }
  pop() {
    const k = this.k, v = this.v, top = v[0], key = k[--this.n], val = v[this.n]
    let i = 0
    for (;;) {
      let c = 2 * i + 1
      if (c >= this.n) break
      if (c + 1 < this.n && k[c + 1] < k[c]) c++
      if (k[c] >= key) break
      k[i] = k[c]; v[i] = v[c]; i = c
    }
    k[i] = key; v[i] = val
    return top
  }
}

// Walking distance in metres from every cell to the nearest exit, and which exit that is.
// Cells next to walls cost a little more, so people keep a body's width off them.
// extra, if given, adds cost per cell (used for "people avoid queues").
export function distanceMap(layout, doorId, extra) {
  const { w, h, cells } = layout
  const n = w * h
  const dist = new Float64Array(n).fill(Infinity)
  const near = new Int32Array(n).fill(-1)
  const cost = new Float32Array(n)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      if (cells[i] === WALL) { cost[i] = Infinity; continue }
      let wall = 0
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy
          if (nx < 0 || ny < 0 || nx >= w || ny >= h || cells[ny * w + nx] === WALL) wall = 1
        }
      cost[i] = 1 + (cells[i] === EXIT ? 0 : 0.6 * wall) + (extra ? extra[i] : 0)
    }
  const heap = new Heap(n * 8 + 8)
  for (let i = 0; i < n; i++) if (cells[i] === EXIT) { dist[i] = 0; near[i] = doorId[i]; heap.push(0, i) }
  while (heap.n) {
    const i = heap.pop(), d = dist[i]
    const x = i % w, y = (i - x) / w
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
        const j = ny * w + nx
        if (cost[j] === Infinity) continue
        if (dx && dy && (cost[y * w + nx] === Infinity || cost[ny * w + x] === Infinity)) continue
        const nd = d + CELL * (dx && dy ? SQRT2 : 1) * 0.5 * (cost[i] + cost[j])
        if (nd < dist[j]) { dist[j] = nd; near[j] = near[i]; heap.push(nd, j) }
      }
  }
  return { dist, near }
}

// For each cell, the unit direction of steepest descent of the distance map.
function directions(layout, dist) {
  const { w, h } = layout
  const dx = new Float32Array(w * h), dy = new Float32Array(w * h)
  const at = (x, y, here) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return here + CELL
    const d = dist[y * w + x]
    return d === Infinity ? here + CELL : d
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x, d = dist[i]
      if (d === Infinity || d === 0) continue
      const gx = at(x + 1, y - 1, d) + 2 * at(x + 1, y, d) + at(x + 1, y + 1, d) - at(x - 1, y - 1, d) - 2 * at(x - 1, y, d) - at(x - 1, y + 1, d)
      const gy = at(x - 1, y + 1, d) + 2 * at(x, y + 1, d) + at(x + 1, y + 1, d) - at(x - 1, y - 1, d) - 2 * at(x, y - 1, d) - at(x + 1, y - 1, d)
      const m = Math.sqrt(gx * gx + gy * gy)
      if (m > 0) { dx[i] = -gx / m; dy[i] = -gy / m }
    }
  return { dx, dy }
}

export function createSim(layout, options = {}) {
  const o = { ...DEFAULTS, ...options }
  if (options.people == null && layout.people != null) o.people = layout.people
  const { w, h, cells } = layout
  const W = w * CELL, H = h * CELL
  const random = rng(o.seed)
  const { id: doorId, list: doorList } = findDoors(layout)
  let field = distanceMap(layout, doorId)
  const fixed = field // where the queue zones are; does not change when people re-route
  let dir = directions(layout, field.dist)

  // Crowding grid.
  const gw = Math.ceil(W / HC), gh = Math.ceil(H / HC), gn = gw * gh
  const start = new Int32Array(gn + 1), order = new Int32Array(Math.max(1, o.people))
  const count = new Uint16Array(gn)
  const peak = new Float32Array(gn), crowdedTime = new Float32Array(gn), now = new Float32Array(gn)

  // Place people at random in start cells, not overlapping.
  const startCells = []
  for (let i = 0; i < cells.length; i++) if (cells[i] === START) startCells.push(i)
  const N = o.people
  const x = new Float32Array(N), y = new Float32Array(N), vx = new Float32Array(N), vy = new Float32Array(N)
  const v0 = new Float32Array(N), state = new Uint8Array(N) // 0 waiting to start, 1 walking, 2 out, 3 never placed
  const leftAt = new Float32Array(N).fill(-1), leftBy = new Int16Array(N).fill(-1), wake = new Float32Array(N)
  let placed = 0
  if (startCells.length && N > 0) {
    const pg = new Map()
    const key = (gx, gy) => gx * 65536 + gy
    const minD2 = (2 * RADIUS) ** 2
    const tries = N * 40
    for (let t = 0; t < tries && placed < N; t++) {
      const c = startCells[Math.floor(random() * startCells.length)]
      const cx = c % w, cy = (c - cx) / w
      const px = (cx + random()) * CELL, py = (cy + random()) * CELL
      if (!roomFor(px, py)) continue
      const gx = Math.floor(px / HC), gy = Math.floor(py / HC)
      let ok = true
      for (let a = -1; a <= 1 && ok; a++)
        for (let b = -1; b <= 1 && ok; b++) {
          const list = pg.get(key(gx + a, gy + b))
          if (list) for (const j of list) if ((x[j] - px) ** 2 + (y[j] - py) ** 2 < minD2) { ok = false; break }
        }
      if (!ok) continue
      x[placed] = px; y[placed] = py
      const k = key(gx, gy)
      if (!pg.has(k)) pg.set(k, [])
      pg.get(k).push(placed)
      placed++
    }
  }
  // Walls, and the outside of the map except just beyond an exit.
  function solid(nx, ny) {
    if (nx >= 0 && ny >= 0 && nx < w && ny < h) return cells[ny * w + nx] === WALL
    const cx = Math.min(w - 1, Math.max(0, nx)), cy = Math.min(h - 1, Math.max(0, ny))
    return cells[cy * w + cx] !== EXIT
  }

  function roomFor(px, py) {
    const cx = Math.floor(px / CELL), cy = Math.floor(py / CELL)
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const nx = cx + a, ny = cy + b
        if (!solid(nx, ny)) continue
        const qx = Math.max(nx * CELL, Math.min(px, (nx + 1) * CELL)), qy = Math.max(ny * CELL, Math.min(py, (ny + 1) * CELL))
        if ((qx - px) ** 2 + (qy - py) ** 2 < RADIUS * RADIUS) return false
      }
    return true
  }
  for (let i = 0; i < N; i++) {
    if (i >= placed) { state[i] = 3; continue }
    let s = o.speedMean
    if (o.speedSpread > 0) {
      const u = Math.max(1e-9, random()), v = random()
      s += o.speedSpread * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
    }
    v0[i] = Math.min(o.speedMean * 1.6, Math.max(o.speedMean * 0.5, s))
    wake[i] = o.reaction > 0 ? random() * o.reaction : 0
  }
  let noWay = 0
  for (let i = 0; i < placed; i++) {
    const c = Math.floor(y[i] / CELL) * w + Math.floor(x[i] / CELL)
    if (field.dist[c] === Infinity) noWay++
  }

  // Queue zone per door: cells within jamReach metres of it, that lead to it.
  const zoneArea = new Float64Array(doorList.length)
  function zones() {
    zoneArea.fill(0)
    for (let i = 0; i < cells.length; i++) if (fixed.near[i] >= 0 && fixed.dist[i] <= o.jamReach && cells[i] !== EXIT) zoneArea[fixed.near[i]] += CELL * CELL
  }
  zones()
  const doorState = doorList.map((d) => ({
    ...d, out: 0, firstOut: -1, lastOut: -1, jamAt: -1, peakQueue: 0, run: 0, jammedFor: 0, queue: 0, density: 0, cells: undefined,
  }))
  const samples = [] // every second: [t, out, ...out per door]

  const sim = {
    layout, options: o, W, H, N, placed, noWay, x, y, vx, vy, state, leftAt, leftBy, doors: doorState,
    t: 0, steps: 0, out: 0, done: placed === 0, grid: { gw, gh, size: HC, count, peak, crowdedTime, now }, doorId, samples,
    field: () => field, step, run, report,
  }

  function bin() {
    count.fill(0)
    for (let i = 0; i < N; i++) {
      if (state[i] > 1) continue
      const g = Math.min(gh - 1, Math.max(0, Math.floor(y[i] / HC))) * gw + Math.min(gw - 1, Math.max(0, Math.floor(x[i] / HC)))
      count[g]++
    }
    start[0] = 0
    for (let g = 0; g < gn; g++) start[g + 1] = start[g] + count[g]
    const fill = start.slice(0, gn)
    for (let i = 0; i < N; i++) {
      if (state[i] > 1) continue
      const g = Math.min(gh - 1, Math.max(0, Math.floor(y[i] / HC))) * gw + Math.min(gw - 1, Math.max(0, Math.floor(x[i] / HC)))
      order[fill[g]++] = i
    }
  }

  function measure() {
    for (let gy = 0, g = 0; gy < gh; gy++)
      for (let gx = 0; gx < gw; gx++, g++) {
        const rho = localDensity(gx, gy)
        now[g] = rho
        if (rho > peak[g]) peak[g] = rho
        if (rho >= o.jamDensity && sim.t > 0) crowdedTime[g] += DT
      }
  }

  function localDensity(gx, gy) {
    let s = 0
    for (let b = -1; b <= 1; b++) {
      const yy = gy + b
      if (yy < 0 || yy >= gh) continue
      for (let a = -1; a <= 1; a++) {
        const xx = gx + a
        if (xx >= 0 && xx < gw) s += count[yy * gw + xx]
      }
    }
    return s / (9 * HC * HC)
  }

  function wallPush(i) {
    const px = x[i], py = y[i]
    const cx = Math.floor(px / CELL), cy = Math.floor(py / CELL)
    let mx = 0, my = 0
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const nx = cx + a, ny = cy + b
        if (!solid(nx, ny)) continue
        const qx = Math.max(nx * CELL, Math.min(px, (nx + 1) * CELL)), qy = Math.max(ny * CELL, Math.min(py, (ny + 1) * CELL))
        const ex = px - qx, ey = py - qy, d = Math.sqrt(ex * ex + ey * ey)
        if (d >= RADIUS) continue
        if (d < 1e-6) return false
        const pen = RADIUS - d
        mx += (ex / d) * pen
        my += (ey / d) * pen
      }
    x[i] = px + mx; y[i] = py + my
    return true
  }

  const ox = new Float32Array(N), oy = new Float32Array(N)
  const nbx = new Float32Array(64), nby = new Float32Array(64), nbd = new Float32Array(64)
  const SEE2 = 1.3 * 1.3
  const { repel, repelRange, wallRepel, timeGap } = o
  const push1 = new Float32Array(2049)
  for (let k = 0; k <= 2048; k++) push1[k] = repel * Math.exp((2 * RADIUS - (k + 0.5) / 2048) / repelRange)

  function step() {
    if (sim.done) return
    const dt = DT
    bin()
    // Steer.
    for (let i = 0; i < N; i++) {
      if (state[i] > 1) continue
      ox[i] = x[i]; oy[i] = y[i]
      if (sim.t < wake[i]) continue
      state[i] = 1
      const fx = x[i] / CELL - 0.5, fy = y[i] / CELL - 0.5
      const ix = Math.floor(fx), iy = Math.floor(fy), ax = fx - ix, ay = fy - iy
      let dxs = 0, dys = 0
      for (let b = 0; b <= 1; b++)
        for (let a = 0; a <= 1; a++) {
          const cx = ix + a, cy = iy + b
          if (cx < 0 || cy < 0 || cx >= w || cy >= h) continue
          const c = cy * w + cx, k = (a ? ax : 1 - ax) * (b ? ay : 1 - ay)
          dxs += dir.dx[c] * k; dys += dir.dy[c] * k
        }
      const m = Math.sqrt(dxs * dxs + dys * dys)
      if (m < 1e-6) { vx[i] *= 0.5; vy[i] *= 0.5; continue }
      const e0x = dxs / m, e0y = dys / m
      // Neighbours and walls push the walking direction sideways.
      const gx = Math.min(gw - 1, Math.max(0, Math.floor(x[i] / HC))), gy = Math.min(gh - 1, Math.max(0, Math.floor(y[i] / HC)))
      let rx0 = 0, ry0 = 0, nb = 0
      const x0 = Math.max(0, gx - 2), x1 = Math.min(gw - 1, gx + 2), y0 = Math.max(0, gy - 2), y1 = Math.min(gh - 1, gy + 2)
      const xi = x[i], yi = y[i]
      for (let yy = y0; yy <= y1; yy++)
        for (let xx = x0; xx <= x1; xx++) {
          const g = yy * gw + xx
          for (let p = start[g], e = start[g + 1]; p < e; p++) {
            const j = order[p]
            const rx = x[j] - xi, ry = y[j] - yi, d2 = rx * rx + ry * ry
            if (d2 >= SEE2 || j === i) continue
            const d = Math.sqrt(d2)
            if (nb < 64) { nbx[nb] = rx; nby[nb] = ry; nbd[nb] = d; nb++ }
            if (d > 1e-6 && d < 1) {
              const f = push1[(d * 2048) | 0] / d
              rx0 -= rx * f; ry0 -= ry * f
            }
          }
        }
      // The nearest wall pushes the walking direction away too.
      {
        const px = x[i], py = y[i], cx = Math.floor(px / CELL), cy = Math.floor(py / CELL)
        let best = 0.5, bx = 0, by = 0
        for (let b = -2; b <= 2; b++)
          for (let a = -2; a <= 2; a++) {
            const nx = cx + a, ny = cy + b
            if (!solid(nx, ny)) continue
            const qx = Math.max(nx * CELL, Math.min(px, (nx + 1) * CELL)), qy = Math.max(ny * CELL, Math.min(py, (ny + 1) * CELL))
            const ux = px - qx, uy = py - qy, d = Math.sqrt(ux * ux + uy * uy)
            if (d > 1e-6 && d < best) { best = d; bx = px - qx; by = py - qy }
          }
        if (best < 0.5) {
          const f = wallRepel * Math.exp((RADIUS - best) / repelRange) / best
          rx0 += bx * f; ry0 += by * f
        }
      }
      let ex = e0x + rx0, ey = e0y + ry0
      const em = Math.sqrt(ex * ex + ey * ey)
      if (em > 1e-6) { ex /= em; ey /= em } else { ex = e0x; ey = e0y }
      // Headway: the nearest person ahead, within a body's width of the line of walking.
      let gap = Infinity
      for (let k = 0; k < nb; k++) {
        const rx = nbx[k], ry = nby[k]
        if (rx * ex + ry * ey <= 0) continue
        const side = rx * ey - ry * ex
        if (side < 2 * RADIUS && side > -2 * RADIUS && nbd[k] < gap) gap = nbd[k]
      }
      const want = Math.min(v0[i], Math.max(0, (gap - 2 * RADIUS) / timeGap))
      const tx = ex * want, ty = ey * want
      const k = Math.min(1, dt / o.ease)
      vx[i] += (tx - vx[i]) * k; vy[i] += (ty - vy[i]) * k
      x[i] += vx[i] * dt; y[i] += vy[i] * dt
    }
    // Push apart.
    const min = 2 * RADIUS, min2 = min * min
    for (let pass = 0; pass < 2; pass++) {
      bin()
      for (let gy = 0; gy < gh; gy++)
        for (let gx = 0; gx < gw; gx++) {
          const g = gy * gw + gx
          for (let p = start[g]; p < start[g + 1]; p++) {
            const i = order[p]
            for (let b = 0; b <= 1; b++)
              for (let a = -1; a <= 1; a++) {
                if (b === 0 && a < 0) continue
                const xx = gx + a, yy = gy + b
                if (xx < 0 || xx >= gw || yy >= gh) continue
                const h2 = yy * gw + xx
                for (let q = h2 === g ? p + 1 : start[h2]; q < start[h2 + 1]; q++) {
                  const j = order[q]
                  const ex = x[j] - x[i], ey = y[j] - y[i], d2 = ex * ex + ey * ey
                  if (d2 >= min2) continue
                  const d = Math.sqrt(d2)
                  let nx, ny
                  if (d < 1e-6) { nx = 1; ny = 0 } else { nx = ex / d; ny = ey / d }
                  const s = (min - d) * 0.5 * o.push
                  x[i] -= nx * s; y[i] -= ny * s; x[j] += nx * s; y[j] += ny * s
                }
              }
          }
        }
      for (let i = 0; i < N; i++) if (state[i] <= 1 && !wallPush(i)) { x[i] = ox[i]; y[i] = oy[i] }
    }
    // Leave, and measure.
    sim.t += dt
    sim.steps++
    for (const d of doorState) d.queue = 0
    for (let i = 0; i < N; i++) {
      if (state[i] > 1) continue
      vx[i] = (x[i] - ox[i]) / dt; vy[i] = (y[i] - oy[i]) / dt
      const cx = Math.floor(x[i] / CELL), cy = Math.floor(y[i] / CELL)
      if (cx < 0 || cy < 0 || cx >= w || cy >= h) { x[i] = ox[i]; y[i] = oy[i]; continue }
      const c = cy * w + cx
      if (cells[c] === EXIT) {
        state[i] = 2
        leftAt[i] = sim.t
        const d = doorState[doorId[c]]
        leftBy[i] = d.id
        d.out++; sim.out++
        if (d.firstOut < 0) d.firstOut = sim.t
        d.lastOut = sim.t
        continue
      }
      const e = fixed.near[c]
      if (e >= 0 && fixed.dist[c] <= o.jamReach) doorState[e].queue++
    }
    bin()
    measure()
    for (const d of doorState) {
      d.density = zoneArea[d.id] > 0 ? d.queue / zoneArea[d.id] : 0
      if (d.density > d.peakQueue) d.peakQueue = d.density
      if (d.density >= o.jamDensity) {
        d.run += dt
        d.jammedFor += dt
        if (d.jamAt < 0 && d.run >= o.jamSeconds - 1e-9) d.jamAt = sim.t - d.run + dt
      } else d.run = 0
    }
    if (sim.steps % Math.round(1 / dt) === 0) samples.push([Math.round(sim.t), sim.out, ...doorState.map((d) => d.out)])
    if (o.avoidQueues && sim.steps % Math.round(2 / dt) === 0) {
      const extra = new Float32Array(cells.length)
      for (let i = 0; i < cells.length; i++) {
        if (cells[i] === WALL) continue
        const cx = i % w, cy = (i - cx) / w
        const g = Math.min(gh - 1, Math.floor((cy * CELL) / HC)) * gw + Math.min(gw - 1, Math.floor((cx * CELL) / HC))
        const rho = localDensity(g % gw, Math.floor(g / gw))
        extra[i] = rho > 1 ? 1.2 * (1 / Math.max(0.05, weidmann(rho)) - 1) : 0
      }
      field = distanceMap(layout, doorId, extra)
      dir = directions(layout, field.dist)
    }
    if (sim.out >= placed - noWay || sim.t >= o.maxTime) sim.done = true
    else if (sim.steps % 600 === 0) {
      // Stop if nobody has moved for a minute.
      if (sim._lastOut === sim.out) sim.done = true
      sim._lastOut = sim.out
    }
  }

  function run(until = o.maxTime) {
    while (!sim.done && sim.t < until - 1e-9) step()
    return sim
  }

  function timeFor(share) {
    const need = Math.ceil((placed - noWay) * share)
    if (need <= 0) return 0
    let k = 0
    const times = []
    for (let i = 0; i < N; i++) if (state[i] === 2) times.push(leftAt[i])
    if (times.length < need) return null
    times.sort((a, b) => a - b)
    k = times[need - 1]
    return Math.round(k * 10) / 10
  }

  function report() {
    const jams = doorState.filter((d) => d.jamAt >= 0).sort((a, b) => a.jamAt - b.jamAt)
    return {
      name: layout.name, asked: N, placed, noWay, out: sim.out, time: Math.round(sim.t * 10) / 10, done: sim.done,
      allOut: sim.out >= placed - noWay && placed > 0, stuck: sim.done ? placed - noWay - sim.out : 0,
      t50: timeFor(0.5), t95: timeFor(0.95), t100: timeFor(1),
      firstJam: jams.length ? { door: jams[0].name, at: Math.round(jams[0].jamAt * 10) / 10 } : null,
      longestJam: jams.length ? (([d]) => ({ door: d.name, seconds: Math.round(d.jammedFor) }))([...jams].sort((a, b) => b.jammedFor - a.jammedFor)) : null,
      doors: doorState.map((d) => ({
        name: d.name, width: d.width, out: d.out, lastOut: d.lastOut < 0 ? null : Math.round(d.lastOut * 10) / 10,
        jamAt: d.jamAt < 0 ? null : Math.round(d.jamAt * 10) / 10, jammedFor: Math.round(d.jammedFor), peakDensity: Math.round(d.peakQueue * 100) / 100,
        flow: d.out > 1 && d.lastOut > d.firstOut ? Math.round(((d.out - 1) / (d.lastOut - d.firstOut)) * 100) / 100 : null,
      })),
      peakDensity: Math.round(Math.max(0, ...peak) * 100) / 100,
    }
  }

  bin()
  measure()
  return sim
}
