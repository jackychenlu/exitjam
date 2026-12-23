// Loads the built page and uses it like a person would. jsdom has no layout or real canvas,
// so this checks behaviour and the pixels handed to the canvas, not looks.
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { JSDOM } from 'jsdom'
import { makePage } from '../build.mjs'
import { decode, encode, EXIT } from '../src/layout.js'
import { PRESETS } from '../src/presets.js'

const html = await makePage()
let dom

function open({ hash = '', language = 'zh-TW' } = {}) {
  const errors = [], frames = [], downloads = [], copied = []
  dom = new JSDOM(html, {
    url: `https://example.test/${hash}`, runScripts: 'dangerously', pretendToBeVisual: false,
    beforeParse(w) {
      w.addEventListener('error', (e) => errors.push(e.error ?? e.message))
      Object.defineProperty(w.navigator, 'language', { value: language })
      Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async (t) => { copied.push(t) } } })
      w.requestAnimationFrame = (f) => frames.push(f)
      w.PointerEvent ??= class extends w.MouseEvent { constructor(t, o = {}) { super(t, o); this.pointerId = o.pointerId ?? 1 } }
      w.URL.createObjectURL = (b) => { downloads.push(b); return 'blob:x' }
      w.URL.revokeObjectURL = () => {}
      w.HTMLAnchorElement.prototype.click = function () { downloads.at(-1).name = this.download }
      w.HTMLCanvasElement.prototype.getContext = function () {
        const c = this
        return {
          createImageData: (w2, h2) => ({ width: w2, height: h2, data: new Uint8ClampedArray(w2 * h2 * 4) }),
          putImageData: (d) => { c.last = d },
        }
      }
    },
  })
  const w = dom.window
  const tick = (n = 1) => { for (let i = 0; i < n && frames.length; i++) frames.shift()(w.performance.now() + i * 100) }
  return { w, d: w.document, $: (id) => w.document.getElementById(id), errors, frames, tick, downloads, copied }
}

afterEach(() => dom?.window.close())

test('opens in Chinese with the warning and two default plans', () => {
  const p = open()
  assert.deepEqual(p.errors, [])
  assert.equal(p.d.documentElement.lang, 'zh-Hant')
  assert.match(p.$('warn').textContent, /僅供示意/)
  assert.match(p.$('warn').textContent, /不能用來做消防/)
  const sides = p.d.querySelectorAll('.side')
  assert.equal(sides.length, 2)
  assert.equal(sides[0].querySelector('.name').value, 'Hall, 4 doors')
  assert.equal(sides[1].querySelector('.name').value, 'Hall, 6 doors')
  const c = sides[0].querySelector('canvas')
  assert.ok(c.width > 300 && c.last, 'plan drawn')
})

test('switches to English and back, and remembers', () => {
  const p = open()
  p.$('lang').click()
  assert.equal(p.d.documentElement.lang, 'en')
  assert.match(p.$('warn').textContent, /Illustrative only/)
  assert.match(p.$('warn').textContent, /fire safety/)
  assert.equal(p.w.localStorage.getItem('exitjam-lang'), 'en')
})

test('runs both plans to the end and compares them', () => {
  const p = open({ hash: '#p=600', language: 'en' })
  p.$('speedMax').click()
  p.$('run').click()
  assert.equal(p.$('run').textContent, 'Pause')
  for (let i = 0; i < 400 && p.frames.length; i++) p.tick()
  const st = p.w.__exitjam
  assert.ok(st.sides.every((s) => s.sim.done), 'both finished')
  assert.match(p.$('compare').textContent, /B empties .* sooner/)
  const text = p.d.querySelectorAll('.summary')[0].textContent
  assert.match(text, /All out at \d+:\d\d/)
  assert.match(text, /Door \d jams first/)
  assert.equal(p.d.querySelectorAll('.summary table')[0].rows.length, 5)
  assert.equal(p.$('viewPeak').getAttribute('aria-pressed'), 'true', 'heat map shown at the end')
  assert.equal(p.$('run').disabled, true)
  assert.deepEqual(p.errors, [])
})

test('saves a GIF clip after running', () => {
  const p = open({ hash: '#p=300', language: 'en' })
  assert.equal(p.$('clip').disabled, true)
  p.$('speedMax').click()
  p.$('run').click()
  for (let i = 0; i < 30; i++) p.tick()
  p.$('clip').click()
  const blob = p.downloads.at(-1)
  assert.equal(blob.type, 'image/gif')
  assert.equal(blob.name, 'exitjam.gif')
  assert.ok(blob.size > 1000)
})

test('drawing an exit snaps to the outside wall and changes the link', () => {
  const p = open({ language: 'en' })
  const side = p.w.__exitjam.sides[0]
  const before = p.w.location.hash
  side.el.querySelector('.t-door').click()
  const c = side.canvas
  // jsdom has no layout, so the page falls back to canvas pixels for the pointer.
  const at = (fx, fy) => ({ clientX: fx * c.width, clientY: fy * c.height, bubbles: true })
  c.dispatchEvent(new p.w.PointerEvent('pointerdown', at(0.5, 0.02)))
  c.dispatchEvent(new p.w.PointerEvent('pointermove', at(0.55, 0.02)))
  c.dispatchEvent(new p.w.PointerEvent('pointerup', at(0.55, 0.02)))
  const l = side.layout
  let top = 0
  for (let x = 0; x < l.w; x++) if (l.cells[x] === EXIT) top++
  assert.ok(top > 10, `exit cells on the top wall: ${top}`)
  assert.notEqual(p.w.location.hash, before)
  const q = new URLSearchParams(p.w.location.hash.slice(1))
  assert.deepEqual([...decode(q.get('a')).cells], [...l.cells])
})

test('a link brings back both plans and the settings', () => {
  const a = PRESETS.concert.make(), b = PRESETS.bottleneck.make(1)
  const p = open({ hash: `#a=${encodeURIComponent(encode(a))}&b=${encodeURIComponent(encode(b))}&p=1234&s=9&j=2.5&q=1` })
  assert.equal(p.$('people').value, '1234')
  assert.equal(p.$('seed').value, '9')
  assert.equal(p.$('jam').value, '2.5')
  assert.equal(p.$('avoid').checked, true)
  assert.equal(p.w.__exitjam.sides[1].layout.name, 'Bottleneck 1 m')
})

test('a broken link falls back to the default plans and says so', () => {
  const p = open({ hash: '#a=nonsense', language: 'en' })
  assert.match(p.$('compare').textContent, /could not be read/)
  assert.equal(p.w.__exitjam.sides[0].layout.name, 'Hall, 4 doors')
})

test('copy A to B, and editing is locked while running', () => {
  const p = open({ hash: '#p=200', language: 'en' })
  const [A, B] = p.w.__exitjam.sides
  A.el.querySelector('.copy').click()
  assert.deepEqual([...B.layout.cells], [...A.layout.cells])
  p.$('run').click()
  const cells = A.layout.cells.slice()
  A.canvas.dispatchEvent(new p.w.PointerEvent('pointerdown', { clientX: 50, clientY: 50, bubbles: true }))
  assert.deepEqual(A.layout.cells, cells)
  assert.match(A.el.querySelector('.status').textContent, /Start over/)
})

test('too many people for the start area is reported', () => {
  const b = PRESETS.bottleneck.make(1)
  const p = open({ hash: `#b=${encodeURIComponent(encode(b))}&p=5000`, language: 'en' })
  p.$('run').click()
  p.tick()
  assert.match(p.d.querySelectorAll('.summary')[1].textContent, /Only \d+ people fit/)
})
