import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CELL, EXIT, START, WALL, blank, border, decode, doors, encode, parse, rect, toText } from '../src/layout.js'
import { PRESETS } from '../src/presets.js'

test('text form round trip', () => {
  const text = 'name: Small room\npeople: 12\n######\n#oooo#\n#....E\n######\n'
  const l = parse(text)
  assert.equal(l.name, 'Small room')
  assert.equal(l.people, 12)
  assert.equal(l.w, 6)
  assert.equal(l.cells[1 * 6 + 1], START)
  assert.equal(l.cells[2 * 6 + 5], EXIT)
  assert.equal(toText(l), text)
})

test('bad characters are named with their place', () => {
  assert.throws(() => parse('####\n#x.#\n####\n####'), /Line 2, column 2/)
})

test('link form round trip for every preset', () => {
  for (const [k, p] of Object.entries(PRESETS)) {
    const l = p.make()
    const back = decode(encode(l))
    assert.deepEqual([...back.cells], [...l.cells], k)
    assert.equal(back.name, l.name)
    assert.equal(back.people, l.people)
    assert.ok(encode(l).length < 3000, `${k} link is short: ${encode(l).length}`)
  }
})

test('link form rejects a short body', () => {
  assert.throws(() => decode('10.10.~W5~'), /Not enough cells/)
})

test('doors are touching exit cells, numbered from the top left', () => {
  const l = blank(20, 10)
  border(l)
  rect(l, 19, 2, 19, 5, EXIT) // 4 cells: 1 m
  rect(l, 4, 0, 11, 0, EXIT) // 8 cells: 2 m
  const { list } = doors(l)
  assert.equal(list.length, 2)
  assert.equal(list[0].width, 8 * CELL)
  assert.equal(list[1].width, 4 * CELL)
  assert.equal(list[0].name, '1')
})

test('the hall presets have the doors they say', () => {
  assert.equal(doors(PRESETS.hall4.make()).list.length, 4)
  assert.equal(doors(PRESETS.hall6.make()).list.length, 6)
  const l = PRESETS.hall4.make()
  assert.equal(l.cells[0], WALL)
  assert.equal(l.people, 10000)
})
