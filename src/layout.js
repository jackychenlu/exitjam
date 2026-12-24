// A venue is a grid of square cells, each CELL metres wide, seen from above.
// Text form, one character per cell:
//   .  floor        #  wall        E  exit (a door to the outside)        o  floor where people start
// Lines before the grid may hold settings such as "name: Hall" or "people: 10000".

export const CELL = 0.25
export const FLOOR = 0, WALL = 1, EXIT = 2, START = 3
const CHAR = ['.', '#', 'E', 'o']
const LINK = 'FWES'
const CODE = { '.': FLOOR, ' ': FLOOR, '#': WALL, E: EXIT, e: EXIT, o: START, O: START }
export const MAX_SIDE = 800

export function blank(w, h, name = '') {
  if (!(w >= 4 && h >= 4 && w <= MAX_SIDE && h <= MAX_SIDE)) throw new Error(`A venue is 4 to ${MAX_SIDE} cells on each side`)
  return { name, w, h, cells: new Uint8Array(w * h), people: null }
}

export function clone(l) {
  return { name: l.name, w: l.w, h: l.h, cells: l.cells.slice(), people: l.people }
}

export function parse(text) {
  const lines = text.replace(/\r/g, '').split('\n')
  let name = '', people = null
  const rows = []
  for (const line of lines) {
    const m = /^\s*(name|people)\s*:\s*(.*)$/i.exec(line)
    if (m && rows.length === 0) {
      if (m[1].toLowerCase() === 'name') name = m[2].trim()
      else people = Math.round(Number(m[2]))
      continue
    }
    if (/^\s*(\/\/|;)/.test(line) || (rows.length === 0 && line.trim() === '')) continue
    if (line.trim() === '' && rows.length) continue
    rows.push(line.replace(/\s+$/, ''))
  }
  if (!rows.length) throw new Error('No grid found')
  const w = Math.max(...rows.map((r) => r.length)), h = rows.length
  const l = blank(Math.max(w, 4), Math.max(h, 4), name)
  rows.forEach((r, y) => {
    for (let x = 0; x < r.length; x++) {
      const c = CODE[r[x]]
      if (c === undefined) throw new Error(`Line ${y + 1}, column ${x + 1}: "${r[x]}" is not one of . # E o`)
      l.cells[y * l.w + x] = c
    }
  })
  if (Number.isFinite(people) && people >= 0) l.people = people
  return l
}

export function toText(l) {
  const out = []
  if (l.name) out.push(`name: ${l.name}`)
  if (l.people != null) out.push(`people: ${l.people}`)
  for (let y = 0; y < l.h; y++) {
    let s = ''
    for (let x = 0; x < l.w; x++) s += CHAR[l.cells[y * l.w + x]]
    out.push(s)
  }
  return out.join('\n') + '\n'
}

// Short form for links: "w.h.runs" where runs are a cell code followed by a count in base 36.
export function encode(l) {
  let s = '', i = 0
  const n = l.cells.length
  while (i < n) {
    const c = l.cells[i]
    let j = i
    while (j < n && l.cells[j] === c) j++
    s += LINK[c] + (j - i).toString(36)
    i = j
  }
  const head = [l.w, l.h, l.people ?? ''].join('.')
  return `${head}~${s}~${encodeURIComponent(l.name ?? '')}`
}

export function decode(str) {
  const [head, body, name = ''] = String(str).split('~')
  const [w, h, people] = head.split('.')
  const l = blank(Number(w), Number(h), decodeURIComponent(name))
  if (people !== '' && people !== undefined) l.people = Number(people)
  const re = /([FWES])([0-9a-z]+)/g
  let i = 0, m
  while ((m = re.exec(body))) {
    const c = LINK.indexOf(m[1])
    const k = parseInt(m[2], 36)
    if (i + k > l.cells.length) throw new Error('Too many cells')
    l.cells.fill(c, i, i + k)
    i += k
  }
  if (i !== l.cells.length) throw new Error('Not enough cells')
  return l
}

// Drawing helpers. Coordinates are in cells; rectangles include both ends.
export function rect(l, x0, y0, x1, y1, code) {
  for (let y = Math.max(0, Math.min(y0, y1)); y <= Math.min(l.h - 1, Math.max(y0, y1)); y++)
    for (let x = Math.max(0, Math.min(x0, x1)); x <= Math.min(l.w - 1, Math.max(x0, x1)); x++) l.cells[y * l.w + x] = code
}

export function line(l, x0, y0, x1, y1, code, size = 1) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1)
  const a = Math.floor((size - 1) / 2), b = size - 1 - a
  for (let s = 0; s <= steps; s++) {
    const x = Math.round(x0 + ((x1 - x0) * s) / steps), y = Math.round(y0 + ((y1 - y0) * s) / steps)
    rect(l, x - a, y - a, x + b, y + b, code)
  }
}

// A box drawn as walls: the line runs inside the two corners, so the box is as big as it was drawn.
export function frame(l, x0, y0, x1, y1, code, size = 1) {
  const [a, b, c, d] = [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]
  const n = size - 1
  rect(l, a, b, c, Math.min(d, b + n), code); rect(l, a, Math.max(b, d - n), c, d, code)
  rect(l, a, b, Math.min(c, a + n), d, code); rect(l, Math.max(a, c - n), b, c, d, code)
}

// Hands are not steady: a line that is nearly level or upright becomes exactly that.
export function straighten(x0, y0, x1, y1) {
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0)
  if (dy <= dx * 0.15) return [x1, y0]
  if (dx <= dy * 0.15) return [x0, y1]
  return [x1, y1]
}

export function border(l) {
  rect(l, 0, 0, l.w - 1, 0, WALL); rect(l, 0, l.h - 1, l.w - 1, l.h - 1, WALL)
  rect(l, 0, 0, 0, l.h - 1, WALL); rect(l, l.w - 1, 0, l.w - 1, l.h - 1, WALL)
}

// Groups touching exit cells into doors, numbered from the top left.
export function doors(l) {
  const id = new Int32Array(l.w * l.h).fill(-1)
  const list = []
  for (let i = 0; i < id.length; i++) {
    if (l.cells[i] !== EXIT || id[i] >= 0) continue
    const d = list.length, stack = [i], cells = []
    id[i] = d
    let minX = l.w, maxX = 0, minY = l.h, maxY = 0
    while (stack.length) {
      const c = stack.pop(), x = c % l.w, y = (c - x) / l.w
      cells.push(c)
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= l.w || ny >= l.h) continue
        const n = ny * l.w + nx
        if (l.cells[n] === EXIT && id[n] < 0) { id[n] = d; stack.push(n) }
      }
    }
    const width = (Math.max(maxX - minX, maxY - minY) + 1) * CELL
    list.push({ id: d, name: String(d + 1), cells, width, x: ((minX + maxX + 1) / 2) * CELL, y: ((minY + maxY + 1) / 2) * CELL })
  }
  return { id, list }
}

export function area(l, code) {
  let n = 0
  for (const c of l.cells) if (c === code) n++
  return n * CELL * CELL
}
