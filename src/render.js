// Draws a venue and its crowd into an indexed picture: one palette number per pixel.
// The page copies these pictures to the screen and the clip writer puts them in a GIF,
// so what you see and what you export are the same pixels.

import { CELL, EXIT, START, WALL, doors } from './layout.js'
import { RADIUS } from './sim.js'
import { drawText, hasGlyphs, textWidth } from './font.js'

export const PALETTE = [
  [255, 255, 255], // 0 page
  [244, 241, 233], // 1 floor
  [232, 225, 208], // 2 floor where people start
  [58, 58, 58], //    3 wall
  [31, 157, 85], //   4 exit
  [200, 40, 40], //   5 exit that is jammed now
  [29, 53, 87], //    6 person
  [34, 34, 34], //    7 text
  [255, 243, 176], // 8  1 - 1.5 people per square metre
  [255, 224, 138], // 9  1.5 - 2
  [255, 192, 97], //  10 2 - 2.5
  [255, 154, 61], //  11 2.5 - 3
  [244, 109, 42], //  12 3 - 3.5
  [224, 67, 43], //   13 3.5 - 4
  [184, 29, 58], //   14 4 - 5
  [122, 15, 69], //   15 5 and more
  [138, 138, 138], // 16 quiet text
]
export const HEAT_STEPS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 5]
export const C = { page: 0, floor: 1, start: 2, wall: 3, exit: 4, jam: 5, person: 6, text: 7, quiet: 16 }

export function heatIndex(rho) {
  let k = -1
  for (let i = 0; i < HEAT_STEPS.length; i++) if (rho >= HEAT_STEPS[i]) k = i
  return k < 0 ? -1 : 8 + k
}

export function image(w, h, fill = 0) {
  const px = new Uint8Array(w * h)
  if (fill) px.fill(fill)
  return { w, h, px }
}

// Paints a venue into img at (ox, oy), ppm pixels per metre.
// what: 'plan' (just the venue), 'live' (crowding now, and people), 'peak' (the worst crowding seen).
export function paint(img, layout, sim, { ox = 0, oy = 0, ppm = 4, what = 'live' } = {}) {
  const pw = Math.round(layout.w * CELL * ppm), ph = Math.round(layout.h * CELL * ppm)
  const col = new Int32Array(pw), gcol = new Int32Array(pw)
  for (let i = 0; i < pw; i++) {
    const m = (i + 0.5) / ppm
    col[i] = Math.min(layout.w - 1, Math.floor(m / CELL))
    if (sim) gcol[i] = Math.min(sim.grid.gw - 1, Math.floor(m / sim.grid.size))
  }
  // Keep the outer wall visible even when a pixel is wider than a square.
  col[0] = 0
  col[pw - 1] = layout.w - 1
  // Live: the floor stays plain and each person takes the colour of the crowding around them.
  const heat = sim && what === 'peak' ? sim.grid.peak : null
  const now = sim ? sim.grid.now : null
  const jammed = new Set()
  if (sim && what === 'live') for (const d of sim.doors) if (d.run > 0) jammed.add(d.id)
  const doorOf = sim ? sim.doorId : null
  for (let j = 0; j < ph; j++) {
    const y = oy + j
    if (y < 0 || y >= img.h) continue
    const m = (j + 0.5) / ppm
    const row = (j === 0 ? 0 : j === ph - 1 ? layout.h - 1 : Math.min(layout.h - 1, Math.floor(m / CELL))) * layout.w
    const grow = sim ? Math.min(sim.grid.gh - 1, Math.floor(m / sim.grid.size)) * sim.grid.gw : 0
    for (let i = 0; i < pw; i++) {
      const x = ox + i
      if (x < 0 || x >= img.w) continue
      const c = layout.cells[row + col[i]]
      let k
      if (c === WALL) k = C.wall
      else if (c === EXIT) k = doorOf && jammed.has(doorOf[row + col[i]]) ? C.jam : C.exit
      else {
        k = c === START && (what === 'plan' || (sim && sim.t === 0)) ? C.start : C.floor
        if (heat) {
          const h = heatIndex(heat[grow + gcol[i]])
          if (h >= 0) k = h
        }
      }
      img.px[y * img.w + x] = k
    }
  }
  if (sim && what === 'live') {
    const r = Math.max(0.5, RADIUS * ppm * 0.85), r2 = r * r, ri = Math.ceil(r)
    for (let n = 0; n < sim.N; n++) {
      if (sim.state[n] > 1) continue
      const cx = sim.x[n] * ppm, cy = sim.y[n] * ppm
      const g = Math.min(sim.grid.gh - 1, Math.floor(sim.y[n] / sim.grid.size)) * sim.grid.gw + Math.min(sim.grid.gw - 1, Math.floor(sim.x[n] / sim.grid.size))
      const hk = heatIndex(now[g]), k = hk >= 0 ? hk : C.person
      for (let b = -ri; b <= ri; b++)
        for (let a = -ri; a <= ri; a++) {
          const px = Math.floor(cx + a), py = Math.floor(cy + b)
          const dx = px + 0.5 - cx, dy = py + 0.5 - cy
          if (r > 0.75 && dx * dx + dy * dy > r2) continue
          if (px < 0 || py < 0 || px >= pw || py >= ph) continue
          const at = (oy + py) * img.w + ox + px
          img.px[at] = k
        }
    }
  }
  // Door numbers, just inside each door, so the results table can be matched to the plan.
  const list = sim ? sim.doors : doors(layout).list
  const scale = ppm >= 6 ? 2 : 1
  for (const d of list) {
    const label = d.name, tw = textWidth(label, scale) + 2 * scale, th = 9 * scale
    let cx = d.x * ppm, cy = d.y * ppm
    const W = pw, H = ph, m = 4 * scale
    if (cx < m * 2) cx += th * 1.6; else if (cx > W - m * 2) cx -= th * 1.6
    if (cy < m * 2) cy += th * 1.6; else if (cy > H - m * 2) cy -= th * 1.6
    const x0 = Math.round(Math.min(W - tw, Math.max(0, cx - tw / 2))), y0 = Math.round(Math.min(H - th, Math.max(0, cy - th / 2)))
    for (let b = 0; b < th; b++)
      for (let a = 0; a < tw; a++) {
        const px = ox + x0 + a, py = oy + y0 + b
        if (px >= 0 && py >= 0 && px < img.w && py < img.h) img.px[py * img.w + px] = C.page
      }
    drawText(img, label, ox + x0 + 2 * scale, oy + y0 + scale, C.text, scale)
  }
  return { w: pw, h: ph }
}

export function clock(t) {
  const s = Math.floor(t + 1e-6)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const DISCLAIMER = 'ILLUSTRATIVE ONLY. NOT FOR FIRE SAFETY OR EVACUATION DESIGN.'

// One clip frame: two venues side by side (or one), each with a title and a clock.
export function frame(panels, { ppm = 2, what = 'live', scale = 1 } = {}) {
  const gap = 8 * scale, head = 22 * scale, foot = 14 * scale
  const sizes = panels.map((p) => ({ w: Math.round(p.layout.w * CELL * ppm), h: Math.round(p.layout.h * CELL * ppm) }))
  const w = Math.max(textWidth(DISCLAIMER, scale) + 2 * gap, sizes.reduce((a, s) => a + s.w, 0) + gap * (panels.length + 1))
  const h = head + Math.max(...sizes.map((s) => s.h)) + foot + gap
  const img = image(w, h)
  let x = gap
  panels.forEach((p, i) => {
    const sim = p.sim
    const title = `${p.label ?? String.fromCharCode(65 + i)}${p.layout.name && hasGlyphs(p.layout.name) ? '  ' + p.layout.name : ''}`
    drawText(img, title, x, 3 * scale, C.text, scale)
    if (sim) {
      const status = what === 'peak' ? `WORST CROWDING. ALL OUT ${sim.done && sim.out >= sim.placed - sim.noWay ? clock(sim.t) : 'NOT YET'}` : `${clock(sim.t)}  OUT ${sim.out}/${sim.placed}`
      drawText(img, status, x, 12 * scale, C.quiet, scale)
    }
    paint(img, p.layout, sim, { ox: x, oy: head, ppm, what })
    x += sizes[i].w + gap
  })
  drawText(img, DISCLAIMER, gap, h - foot + 3 * scale, C.quiet, scale)
  return img
}
