// Ready-made venues. Sizes are in cells of 0.25 m, so 4 cells make a metre.
import { EXIT, FLOOR, START, WALL, blank, border, rect } from './layout.js'

const M = 4 // cells per metre

function door(l, side, at, width) {
  // side: 'n' 's' 'w' 'e'; at: centre in metres along that wall; width in metres
  const n = Math.round(width * M), a = Math.round(at * M) - Math.floor(n / 2), b = a + n - 1
  if (side === 'n') rect(l, a, 0, b, 0, EXIT)
  if (side === 's') rect(l, a, l.h - 1, b, l.h - 1, EXIT)
  if (side === 'w') rect(l, 0, a, 0, b, EXIT)
  if (side === 'e') rect(l, l.w - 1, a, l.w - 1, b, EXIT)
}

function hall(name) {
  const l = blank(90 * M, 56 * M, name)
  border(l)
  rect(l, 2 * M, 2 * M, l.w - 1 - 2 * M, l.h - 1 - 2 * M, START)
  l.people = 10000
  return l
}

export const PRESETS = {
  hall4: {
    title: { en: 'Hall, 4 doors', zh: '展演廳，4 個門' },
    make() {
      const l = hall('Hall, 4 doors')
      door(l, 's', 38, 3); door(l, 's', 52, 3)
      door(l, 'w', 28, 1.8); door(l, 'e', 28, 1.8)
      return l
    },
  },
  hall6: {
    title: { en: 'Hall, 6 doors', zh: '展演廳，6 個門' },
    make() {
      const l = PRESETS.hall4.make()
      l.name = 'Hall, 6 doors'
      door(l, 'n', 22, 2.4); door(l, 'n', 68, 2.4)
      return l
    },
  },
  concert: {
    title: { en: 'Concert with a stage', zh: '有舞台的演唱會' },
    make() {
      const l = hall('Concert with a stage')
      rect(l, 25 * M, 1, 65 * M, 9 * M, WALL) // stage
      rect(l, 2 * M, 2 * M, 24 * M, 9 * M, FLOOR); rect(l, 66 * M, 2 * M, l.w - 1 - 2 * M, 9 * M, FLOOR)
      rect(l, 3 * M, 32 * M, 40 * M, 32 * M + 1, WALL) // a long bar counter
      door(l, 's', 45, 4); door(l, 'w', 40, 2); door(l, 'e', 40, 2); door(l, 'w', 6, 1.2)
      return l
    },
  },
  bottleneck: {
    title: { en: 'Bottleneck test, 250 people', zh: '窄門測試，250 人' },
    make(width = 1.2) {
      const l = blank(14 * M, 10 * M, `Bottleneck ${width} m`)
      border(l)
      rect(l, 1, 1, 10 * M - 2, l.h - 2, START)
      rect(l, 10 * M - 1, 0, 12 * M - 1, l.h - 1, WALL)
      const cells = Math.round(width * M), y0 = Math.floor(l.h / 2) - Math.floor(cells / 2)
      rect(l, 10 * M - 1, y0, 12 * M - 1, y0 + cells - 1, FLOOR)
      rect(l, 12 * M, 1, l.w - 2, l.h - 2, FLOOR)
      rect(l, l.w - 1, 1, l.w - 1, l.h - 2, EXIT)
      l.people = 250
      return l
    },
  },
}

export function corridor(length = 40, width = 2) {
  const l = blank(length * M + 4, width * M + 2, `Corridor ${length} m`)
  border(l)
  rect(l, 1, 1, 2, l.h - 2, START)
  rect(l, l.w - 1, 1, l.w - 1, l.h - 2, EXIT)
  l.people = 1
  return l
}
