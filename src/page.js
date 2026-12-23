// The web page: two plans side by side, drawn with the mouse, run with the same crowd.
import { CELL, EXIT, WALL, blank, border, clone, decode, encode, line, parse, toText } from './layout.js'
import { PRESETS } from './presets.js'
import { createSim } from './sim.js'
import { HEAT_STEPS, PALETTE, clock, image, paint } from './render.js'
import { Recorder } from './clip.js'
import { TEXT } from './text.js'

const $ = (id) => document.getElementById(id)
const memory = {
  get: (k) => { try { return localStorage.getItem('exitjam-' + k) } catch { return null } },
  set: (k, v) => { try { localStorage.setItem('exitjam-' + k, v) } catch {} },
}
let lang = memory.get('lang') ?? (navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en')
const T = () => TEXT[lang]
const LETTERS = ['A', 'B']
const RGBA = new Uint32Array(PALETTE.map(([r, g, b]) => (255 << 24) | (b << 16) | (g << 8) | r))

const state = {
  sides: [], running: false, speed: 5, view: 'live', recorder: null, last: 0, rate: 0, rateClock: [0, 0, 0],
  settings: { people: 10000, seed: 1, jam: 3, avoid: false },
}
window.__exitjam = state

function defaultLayouts() {
  return [PRESETS.hall4.make(), PRESETS.hall6.make()]
}

function readHash() {
  const q = new URLSearchParams(location.hash.slice(1))
  let layouts = defaultLayouts(), bad = false
  try {
    if (q.get('a')) layouts[0] = decode(q.get('a'))
    if (q.get('b')) layouts[1] = decode(q.get('b'))
  } catch {
    layouts = defaultLayouts(); bad = true
  }
  const num = (k, lo, hi, d) => { const v = Number(q.get(k)); return q.has(k) && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d }
  state.settings.people = Math.round(num('p', 0, 50000, 10000))
  state.settings.seed = Math.round(num('s', 1, 999999, 1))
  state.settings.jam = num('j', 0.5, 7, 3)
  state.settings.avoid = q.get('q') === '1'
  return { layouts, bad }
}

function writeHash() {
  const q = new URLSearchParams()
  q.set('a', encode(state.sides[0].layout)); q.set('b', encode(state.sides[1].layout))
  q.set('p', state.settings.people); q.set('s', state.settings.seed); q.set('j', state.settings.jam)
  if (state.settings.avoid) q.set('q', '1')
  history.replaceState(null, '', '#' + q.toString())
}

function ppmFor(layout) {
  const metres = layout.w * CELL
  return Math.max(2, Math.min(12, Math.floor(760 / metres)))
}

function draw(side) {
  const { layout, sim, canvas } = side
  const ppm = ppmFor(layout)
  const w = Math.round(layout.w * CELL * ppm), h = Math.round(layout.h * CELL * ppm)
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  const img = image(w, h)
  paint(img, layout, sim, { ppm, what: sim ? (state.view === 'peak' ? 'peak' : 'live') : 'plan' })
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const data = ctx.createImageData(w, h)
  const out = new Uint32Array(data.data.buffer)
  for (let i = 0; i < img.px.length; i++) out[i] = RGBA[img.px[i]]
  ctx.putImageData(data, 0, 0)
}

function makeSims() {
  const s = state.settings
  for (const side of state.sides) {
    side.sim = createSim(side.layout, { people: s.people, seed: s.seed, jamDensity: s.jam, avoidQueues: s.avoid })
  }
  state.recorder = new Recorder(state.sides.map((d, i) => ({ layout: d.layout, sim: d.sim, label: LETTERS[i] })), { every: 2, ppm: 3 })
  state.recorder.capture()
}

function stopSims() {
  state.running = false
  for (const side of state.sides) side.sim = null
  state.recorder = null
  state.view = 'live'
}

function changed(side) {
  stopSims()
  writeHash()
  showAll()
}

function setLayout(side, layout) {
  side.layout = layout
  side.el.querySelector('.name').value = layout.name ?? ''
  changed(side)
}

function cellAt(side, e) {
  const r = side.canvas.getBoundingClientRect()
  const cw = r.width || side.canvas.width, ch = r.height || side.canvas.height
  const fx = (e.clientX - r.left) / cw, fy = (e.clientY - r.top) / ch
  return [Math.floor(fx * side.layout.w), Math.floor(fy * side.layout.h)]
}

function buildSide(i, layout) {
  const el = $('side').content.firstElementChild.cloneNode(true)
  const side = { i, el, layout, sim: null, canvas: el.querySelector('canvas'), tool: WALL, size: 4, drawing: null }
  el.querySelector('.letter').textContent = LETTERS[i]
  el.querySelector('.name').value = layout.name ?? ''
  el.querySelector('.name').oninput = (e) => { side.layout.name = e.target.value; writeHash() }
  const sel = el.querySelector('.preset')
  sel.onchange = () => {
    if (!sel.value) return
    setLayout(side, PRESETS[sel.value].make())
    sel.value = ''
  }
  for (const b of el.querySelectorAll('[data-tool]')) b.onclick = () => { side.tool = Number(b.dataset.tool); showTools(side) }
  el.querySelector('.size').onchange = (e) => { side.size = Number(e.target.value) }
  el.querySelector('.copy').onclick = () => {
    const other = state.sides[1 - i]
    setLayout(other, clone(side.layout))
  }
  el.querySelector('.clear').onclick = () => {
    const l = blank(side.layout.w, side.layout.h, side.layout.name)
    border(l)
    setLayout(side, l)
  }
  el.querySelector('.save').onclick = () => download(new Blob([toText(side.layout)], { type: 'text/plain' }), `${(side.layout.name || 'venue-' + LETTERS[i]).replace(/[^\w\u4e00-\u9fff-]+/g, '-')}.txt`)
  const file = el.querySelector('.file')
  el.querySelector('.open').onclick = () => file.click()
  file.onchange = async () => {
    const f = file.files?.[0]
    if (!f) return
    try {
      const l = parse(await f.text())
      if (!l.name) l.name = f.name.replace(/\.[^.]+$/, '')
      setLayout(side, l)
    } catch (err) {
      side.el.querySelector('.status').textContent = T().fileBad + err.message
    }
    file.value = ''
  }
  const c = side.canvas
  c.addEventListener('pointerdown', (e) => {
    if (side.sim) { side.el.querySelector('.status').textContent = T().lockedHint; return }
    side.drawing = cellAt(side, e)
    paintAt(side, side.drawing, side.drawing)
    c.setPointerCapture?.(e.pointerId)
  })
  c.addEventListener('pointermove', (e) => {
    if (!side.drawing) return
    const p = cellAt(side, e)
    paintAt(side, side.drawing, p)
    side.drawing = p
  })
  const end = () => { if (side.drawing) { side.drawing = null; writeHash() } }
  c.addEventListener('pointerup', end)
  c.addEventListener('pointercancel', end)
  $('sides').append(el)
  return side
}

function paintAt(side, [x0, y0], [x1, y1]) {
  const l = side.layout
  // Exits only make sense on the edge, so the door brush snaps to the nearest outside wall.
  if (side.tool === EXIT) {
    const snap = ([x, y]) => {
      const d = [x, l.w - 1 - x, y, l.h - 1 - y], k = d.indexOf(Math.min(...d))
      return k === 0 ? [0, y] : k === 1 ? [l.w - 1, y] : k === 2 ? [x, 0] : [x, l.h - 1]
    }
    ;[x0, y0] = snap([x0, y0]); [x1, y1] = snap([x1, y1])
    const n = Math.max(1, side.size)
    const lo = Math.floor((n - 1) / 2), hi = n - 1 - lo
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1)
    for (let s = 0; s <= steps; s++) {
      const x = Math.round(x0 + ((x1 - x0) * s) / steps), y = Math.round(y0 + ((y1 - y0) * s) / steps)
      const vertical = x === 0 || x === l.w - 1
      for (let k = -lo; k <= hi; k++) {
        const cx = vertical ? x : x + k, cy = vertical ? y + k : y
        if (cx >= 0 && cy >= 0 && cx < l.w && cy < l.h) l.cells[cy * l.w + cx] = EXIT
      }
    }
  } else line(l, x0, y0, x1, y1, side.tool, side.size)
  draw(side)
}

function showTools(side) {
  for (const b of side.el.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String(Number(b.dataset.tool) === side.tool))
}

function download(blob, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

function summary(side) {
  const t = T(), box = side.el.querySelector('.summary'), status = side.el.querySelector('.status')
  box.textContent = ''
  const { sim } = side
  if (!sim) { status.textContent = t.waiting; return }
  status.textContent = t.clockLine(clock(sim.t), sim.out, sim.placed, state.running && state.rate ? Math.round(state.rate) : 0)
  const r = sim.report()
  const p = (text, cls) => { const e = document.createElement('p'); e.textContent = text; if (cls) e.className = cls; box.append(e) }
  if (r.placed < r.asked) p(t.fit(r.placed, r.asked), 'note')
  if (r.noWay) p(t.noWay(r.noWay), 'note')
  if (sim.done) {
    if (r.allOut) p(t.allOut(clock(r.t100), clock(r.t50), clock(r.t95)))
    else p(t.notAll(r.out, clock(r.time), r.stuck) + (r.stuck ? ' ' + t.stopped : ''), 'note')
  }
  if (r.firstJam) p(t.jams(r.firstJam.door, clock(r.firstJam.at), r.longestJam.door, clock(r.longestJam.seconds)))
  else if (sim.done) p(t.noJam)
  if (r.doors.length) {
    const table = document.createElement('table')
    const head = table.insertRow()
    for (const h of t.head) { const th = document.createElement('th'); th.textContent = h; head.append(th) }
    for (const d of r.doors) {
      const row = table.insertRow()
      for (const v of [d.name, `${d.width.toFixed(2)} m`, d.out, d.lastOut == null ? '-' : clock(d.lastOut), d.jammedFor ? clock(d.jammedFor) : '-']) row.insertCell().textContent = v
    }
    box.append(table)
  }
}

function compareLine() {
  const t = T(), [a, b] = state.sides
  let text = ''
  if (a.sim?.done && b.sim?.done) {
    const ra = a.sim.report(), rb = b.sim.report()
    if (ra.allOut && rb.allOut) {
      const d = ra.t100 - rb.t100
      text = Math.abs(d) < 0.05 ? t.same : t.sooner(d > 0 ? 'B' : 'A', clock(Math.abs(d)))
    }
  }
  $('compare').textContent = text
}

function showButtons() {
  const t = T()
  const any = state.sides.some((s) => s.sim)
  const allDone = any && state.sides.every((s) => s.sim?.done)
  $('run').textContent = state.running ? t.pause : any && !allDone ? t.resume : t.run
  $('run').disabled = allDone
  $('clip').disabled = !state.recorder
  $('clip').title = state.recorder ? t.recorded(state.recorder.frames) : t.clipNone
  for (const b of document.querySelectorAll('[data-speed]')) b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === state.speed))
  for (const b of document.querySelectorAll('[data-view]')) { b.setAttribute('aria-pressed', String(b.dataset.view === state.view)); b.disabled = !any }
  for (const s of state.sides) s.canvas.classList.toggle('editing', !s.sim)
}

function showAll() {
  for (const s of state.sides) { draw(s); summary(s) }
  compareLine()
  showButtons()
}

function showText() {
  const t = T()
  document.documentElement.lang = lang === 'zh' ? 'zh-Hant' : 'en'
  document.title = t.title
  $('intro').textContent = t.intro
  $('lang').textContent = t.other
  $('warn').textContent = t.warn
  $('reset').textContent = t.reset
  $('speedLabel').textContent = t.speed
  $('speedMax').textContent = t.max
  $('viewLabel').textContent = t.view
  $('viewLive').textContent = t.live
  $('viewPeak').textContent = t.heat
  $('clip').textContent = t.clip
  $('link').textContent = t.link
  $('peopleLabel').textContent = t.people
  $('seedLabel').textContent = t.seed
  $('jamLabel').textContent = t.jam
  $('avoidLabel').textContent = t.avoid
  $('about').textContent = t.about
  for (const side of state.sides) {
    const el = side.el
    el.querySelector('.presetLabel').textContent = t.preset
    const sel = el.querySelector('.preset')
    sel.textContent = ''
    sel.append(new Option('…', ''))
    for (const [k, p] of Object.entries(PRESETS)) sel.append(new Option(p.title[lang], k))
    el.querySelector('.toolsLabel').textContent = t.tools
    el.querySelector('.t-wall').textContent = t.wall
    el.querySelector('.t-door').textContent = t.door
    el.querySelector('.t-crowd').textContent = t.crowd
    el.querySelector('.t-floor').textContent = t.floor
    el.querySelector('.sizeLabel').textContent = t.size
    el.querySelector('.copy').textContent = t.copyTo(LETTERS[1 - side.i])
    el.querySelector('.clear').textContent = t.clear
    el.querySelector('.save').textContent = t.save
    el.querySelector('.open').textContent = t.open
    el.querySelector('.hint').textContent = t.help
    el.querySelector('.name').setAttribute('aria-label', `${LETTERS[side.i]} ${t.name}`)
    side.canvas.setAttribute('role', 'img')
    side.canvas.setAttribute('aria-label', t.canvas(LETTERS[side.i], side.layout.name || ''))
    showTools(side)
  }
  const legend = $('legend')
  legend.textContent = ''
  const lab = (s) => { const e = document.createElement('span'); e.className = 'lab'; e.textContent = s; legend.append(e) }
  lab(t.legend + ':')
  HEAT_STEPS.forEach((v, k) => {
    const sw = document.createElement('span')
    sw.className = 'sw'
    sw.style.background = `rgb(${PALETTE[8 + k].join(',')})`
    legend.append(sw)
    lab(k === HEAT_STEPS.length - 1 ? `${v}+` : `${v}`)
  })
  lab(t.legendNote)
  showAll()
}

function frame(ts) {
  if (!state.running) return
  const real = state.last ? Math.min(0.25, (ts - state.last) / 1000) : 0
  state.last = ts
  const t0 = performance.now()
  const sims = state.sides.map((s) => s.sim)
  const target = state.speed ? Math.min(...sims.map((s) => s.t)) + real * state.speed : Infinity
  const before = Math.min(...sims.map((s) => s.t))
  let steps = 0
  while (performance.now() - t0 < 30) {
    let moved = false
    for (const s of sims) if (!s.done && s.t < target - 1e-9) { s.step(); moved = true; steps++ }
    state.recorder?.capture()
    if (!moved) break
  }
  const after = Math.min(...sims.map((s) => (s.done ? s.t : s.t)))
  // Smoothed simulated seconds per real second.
  if (real > 0) state.rate = state.rate * 0.9 + ((after - before) / real) * 0.1
  if (sims.every((s) => s.done)) { state.running = false; state.view = 'peak' }
  showAll()
  if (state.running) requestAnimationFrame(frame)
}

function start() {
  if (state.running) { state.running = false; showButtons(); return }
  if (!state.sides.every((s) => s.sim)) makeSims()
  state.running = true
  state.last = 0
  state.view = 'live'
  showAll()
  requestAnimationFrame(frame)
}

function init() {
  const { layouts, bad } = readHash()
  state.sides = layouts.map((l, i) => buildSide(i, l))
  $('people').value = state.settings.people
  $('seed').value = state.settings.seed
  $('jam').value = state.settings.jam
  $('avoid').checked = state.settings.avoid
  const setting = (id, key, f) => { $(id).onchange = (e) => { state.settings[key] = f(e.target); stopSims(); writeHash(); showAll() } }
  setting('people', 'people', (e) => Math.min(50000, Math.max(0, Math.round(Number(e.value) || 0))))
  setting('seed', 'seed', (e) => Math.max(1, Math.round(Number(e.value) || 1)))
  setting('jam', 'jam', (e) => Math.min(7, Math.max(0.5, Number(e.value) || 3)))
  setting('avoid', 'avoid', (e) => e.checked)
  $('run').onclick = start
  $('reset').onclick = () => { stopSims(); showAll() }
  for (const b of document.querySelectorAll('[data-speed]')) b.onclick = () => { state.speed = Number(b.dataset.speed); showButtons() }
  for (const b of document.querySelectorAll('[data-view]')) b.onclick = () => { state.view = b.dataset.view; showAll() }
  $('clip').onclick = () => {
    if (!state.recorder) return
    download(new Blob([state.recorder.finish()], { type: 'image/gif' }), 'exitjam.gif')
  }
  $('link').onclick = async () => {
    writeHash()
    const b = $('link')
    try { await navigator.clipboard.writeText(location.href); b.textContent = T().copied }
    catch { b.textContent = T().selected; prompt?.('', location.href) }
    setTimeout(() => { b.textContent = T().link }, 1500)
  }
  $('lang').onclick = () => { lang = lang === 'zh' ? 'en' : 'zh'; memory.set('lang', lang); showText() }
  writeHash()
  showText()
  if (bad) $('compare').textContent = T().bad
}

init()
