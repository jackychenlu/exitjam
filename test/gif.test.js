import assert from 'node:assert/strict'
import { test } from 'node:test'
import omggif from 'omggif'
import { GifWriter } from '../src/gif.js'
import { Recorder, recordAll } from '../src/clip.js'
import { PALETTE, frame } from '../src/render.js'
import { PRESETS } from '../src/presets.js'
import { createSim } from '../src/sim.js'
import { drawText, hasGlyphs } from '../src/font.js'

function decodeAll(bytes) {
  const r = new omggif.GifReader(Buffer.from(bytes))
  const out = []
  for (let i = 0; i < r.numFrames(); i++) {
    const rgba = new Uint8Array(r.width * r.height * 4)
    r.decodeAndBlitFrameRGBA(i, rgba)
    out.push({ rgba, info: r.frameInfo(i) })
  }
  return { r, out }
}

test('GIF frames decode back to the same pixels, including long noisy ones', () => {
  const w = 300, h = 200
  const g = new GifWriter(w, h, PALETTE)
  const frames = []
  let seed = 1
  for (let f = 0; f < 3; f++) {
    const px = new Uint8Array(w * h)
    for (let i = 0; i < px.length; i++) {
      seed = (seed * 1103515245 + 12345) >>> 0
      px[i] = f === 0 ? (i % 7) : f === 1 ? (seed >>> 16) % PALETTE.length : (i >> 9) % 3
    }
    frames.push(px)
    g.add(px, 10 + f)
  }
  const { r, out } = decodeAll(g.finish())
  assert.equal(r.width, w)
  assert.equal(r.numFrames(), 3)
  assert.equal(r.loopCount(), 0)
  out.forEach(({ rgba, info }, f) => {
    assert.equal(info.delay, 10 + f)
    for (let i = 0; i < w * h; i += 97) {
      const c = PALETTE[frames[f][i]]
      assert.deepEqual([rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]], c, `frame ${f} pixel ${i}`)
    }
  })
})

test('a one pixel GIF is valid', () => {
  const g = new GifWriter(1, 1, [[0, 0, 0], [255, 255, 255]])
  g.add(Uint8Array.of(1))
  const { out } = decodeAll(g.finish())
  assert.deepEqual([...out[0].rgba.slice(0, 3)], [255, 255, 255])
})

test('the recorder can hand out the clip and keep recording', () => {
  const l = PRESETS.bottleneck.make(1.2)
  const sim = createSim(l, { people: 100 })
  const rec = new Recorder([{ layout: l, sim }], { every: 1 })
  rec.capture()
  for (let i = 0; i < 50; i++) { sim.step(); rec.capture() }
  const first = rec.finish()
  for (let i = 0; i < 50; i++) { sim.step(); rec.capture() }
  const second = rec.finish()
  assert.equal(new omggif.GifReader(Buffer.from(first)).numFrames(), 6 + 2)
  assert.equal(new omggif.GifReader(Buffer.from(second)).numFrames(), 11 + 2)
})

test('a whole run of two plans makes a clip that ends on the heat map', () => {
  const a = PRESETS.hall4.make(), b = PRESETS.hall6.make()
  const bytes = recordAll([{ layout: a, sim: createSim(a, { people: 300 }) }, { layout: b, sim: createSim(b, { people: 300 }) }], { every: 5, ppm: 2 })
  const { r, out } = decodeAll(bytes)
  assert.ok(r.numFrames() > 5)
  assert.equal(out.at(-1).info.delay, 400)
  assert.ok(r.width > 2 * 90 * 2)
})

test('frames carry the disclaimer text', () => {
  const l = PRESETS.hall4.make()
  const img = frame([{ layout: l, sim: null }], { ppm: 2 })
  const bottom = img.px.subarray(img.w * (img.h - 10))
  assert.ok(bottom.some((v) => v === 16), 'grey text in the last rows')
})

test('font covers what clips write, and draws something', () => {
  assert.ok(hasGlyphs('ILLUSTRATIVE ONLY. 12:34 OUT 9/10 (A) 50%'))
  assert.ok(!hasGlyphs('展演廳'))
  const img = { w: 40, h: 10, px: new Uint8Array(400) }
  drawText(img, 'A1', 0, 0, 7)
  assert.ok(img.px.filter((v) => v === 7).length > 15)
})
