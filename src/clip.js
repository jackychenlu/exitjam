// Records a short GIF while the crowd runs: one frame every few simulated seconds,
// then a last frame with the worst crowding each place saw.
import { GifWriter } from './gif.js'
import { PALETTE, frame } from './render.js'

export class Recorder {
  // panels: [{ layout, sim, label }]
  constructor(panels, { every = 2, fps = 10, maxFrames = 300, ppm = 2, scale = 1 } = {}) {
    this.panels = panels
    this.every = every; this.delay = Math.round(100 / fps); this.maxFrames = maxFrames
    this.opts = { ppm, scale }
    this.gif = null
    this.next = 0
  }

  get frames() { return this.gif ? this.gif.frames : 0 }
  get full() { return this.frames >= this.maxFrames }

  // Call after stepping. Adds a frame each time the slowest panel passes the next mark.
  capture() {
    const t = Math.min(...this.panels.map((p) => (p.sim.done ? Infinity : p.sim.t)))
    while (!this.full && (t >= this.next - 1e-6 || (t === Infinity && this.next === 0))) {
      this.add(frame(this.panels, { ...this.opts, what: 'live' }), this.delay)
      this.next += this.every
      if (t === Infinity) break
    }
  }

  add(img, delay) {
    if (!this.gif) this.gif = new GifWriter(img.w, img.h, PALETTE)
    this.gif.add(img.px, delay)
  }

  // The clip so far, ending on the latest picture and then the worst crowding.
  // Recording can go on afterwards.
  finish() {
    const live = frame(this.panels, { ...this.opts, what: 'live' })
    if (!this.gif) this.gif = new GifWriter(live.w, live.h, PALETTE)
    const peak = frame(this.panels, { ...this.opts, what: 'peak' })
    return this.gif.bytes([this.gif.encode(live.px, 150), this.gif.encode(peak.px, 400)])
  }
}

// Runs every panel to the end and returns the GIF bytes.
export function recordAll(panels, options = {}) {
  const rec = new Recorder(panels, options)
  rec.capture()
  while (panels.some((p) => !p.sim.done)) {
    for (const p of panels) if (!p.sim.done) p.sim.step()
    rec.capture()
  }
  return rec.finish()
}
