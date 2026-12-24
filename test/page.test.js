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
      w.Element.prototype.setPointerCapture = () => {} // jsdom knows no active pointer and would throw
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

const drag = (p, side, ...points) => {
  const c = side.canvas
  const [w, h] = [side.layout.w, side.layout.h]
  points.forEach(([x, y], i) => {
    const at = { clientX: ((x + 0.5) / w) * c.width, clientY: ((y + 0.5) / h) * c.height, bubbles: true }
    c.dispatchEvent(new p.w.PointerEvent(i ? 'pointermove' : 'pointerdown', at))
    if (i === points.length - 1) c.dispatchEvent(new p.w.PointerEvent('pointerup', at))
  })
}
const choose = (p, el, value) => { el.value = value; el.dispatchEvent(new p.w.Event('change')) }

test('a new plan of any size, drawn with boxes and lines, then undone and redone', () => {
  const p = open({ language: 'en' })
  const side = p.w.__exitjam.sides[0]
  const el = (c) => side.el.querySelector(c)
  const old = [...side.layout.cells]
  assert.equal(el('.undo').disabled, true)
  el('.width').value = '10'
  el('.height').value = '7.5'
  el('.new').click()
  assert.deepEqual([side.layout.w, side.layout.h], [40, 30])
  const cell = (x, y) => side.layout.cells[y * 40 + x]

  choose(p, el('.size'), '1')
  choose(p, el('.shape'), 'box')
  drag(p, side, [5, 5], [30, 25], [15, 12]) // changed their mind on the way
  assert.deepEqual([cell(5, 5), cell(15, 12), cell(10, 12), cell(10, 8), cell(30, 25)], [1, 1, 1, 0, 0])
  el('.t-crowd').click()
  drag(p, side, [6, 6], [14, 11])
  assert.equal(side.layout.cells.filter((c) => c === 3).length, 9 * 6)
  el('.t-wall').click()
  choose(p, el('.shape'), 'line')
  drag(p, side, [20, 20], [35, 21])
  assert.deepEqual([cell(20, 20), cell(35, 20), cell(35, 21)], [1, 1, 0], 'nearly level is level')

  const done = [...side.layout.cells]
  p.d.body.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))
  assert.equal(cell(35, 20), 0)
  assert.equal(cell(14, 11), 3)
  el('.undo').click(); el('.undo').click(); el('.undo').click()
  assert.deepEqual([...side.layout.cells], old, 'back to the first plan, size and all')
  assert.equal(el('.width').value, String(side.layout.w / 4))
  assert.equal(el('.undo').disabled, true)
  for (let i = 0; i < 4; i++) el('.redo').click()
  assert.deepEqual([...side.layout.cells], done)
  assert.equal(el('.redo').disabled, true)
  assert.deepEqual([...decode(new URLSearchParams(p.w.location.hash.slice(1)).get('a')).cells], done)
  assert.deepEqual(p.errors, [])
})

test('a floor plan picture sets the size of the venue and stays out of the link', () => {
  const p = open({ language: 'en' })
  const side = p.w.__exitjam.sides[1]
  const el = (c) => side.el.querySelector(c)
  const img = el('.trace')
  assert.equal(img.hidden, true)
  el('.width').value = '50'
  Object.defineProperties(img, { naturalWidth: { value: 1000 }, naturalHeight: { value: 600 } })
  Object.defineProperty(el('.picture'), 'files', { value: [new p.w.File(['x'], 'my hall.png')] })
  el('.picture').dispatchEvent(new p.w.Event('change'))
  img.dispatchEvent(new p.w.Event('load'))
  assert.equal(img.hidden, false)
  assert.deepEqual([side.layout.w, side.layout.h, side.layout.name], [200, 120, 'my hall'])
  assert.match(el('.status').textContent, /50 × 30 m/)
  assert.ok(side.canvas.classList.contains('over'))
  assert.doesNotMatch(p.w.location.hash, /blob/)
  // A second picture that is still loading does not come after someone who went on drawing.
  const cells = [...side.layout.cells]
  el('.picture').dispatchEvent(new p.w.Event('change'))
  choose(p, el('.shape'), 'free')
  drag(p, side, [50, 50], [60, 50])
  img.dispatchEvent(new p.w.Event('load'))
  assert.equal(side.layout.cells[50 * 200 + 55], 1, 'the drawing is still there')
  el('.name').value = 'Town hall'
  el('.name').dispatchEvent(new p.w.Event('input'))
  el('.undo').click()
  assert.deepEqual([...side.layout.cells], cells)
  assert.equal(side.layout.name, 'Town hall', 'undoing a stroke leaves the name')
  el('.redo').click()
  assert.deepEqual([side.layout.name, side.layout.cells[50 * 200 + 55]], ['Town hall', 1])
  el('.undo').click(); el('.undo').click()
  assert.equal(side.layout.name, 'Hall, 6 doors', 'undoing a whole new plan brings its name back')
  el('.redo').click()
  el('.picture').dispatchEvent(new p.w.Event('change'))
  img.dispatchEvent(new p.w.Event('load'))
  el('.tracer').click()
  assert.equal(img.hidden, true)
  assert.equal(side.layout.w, 200, 'what was drawn stays')
  assert.deepEqual(p.errors, [])
})

test('too many people for the start area is reported', () => {
  const b = PRESETS.bottleneck.make(1)
  const p = open({ hash: `#b=${encodeURIComponent(encode(b))}&p=5000`, language: 'en' })
  p.$('run').click()
  p.tick()
  assert.match(p.d.querySelectorAll('.summary')[1].textContent, /Only \d+ people fit/)
})
