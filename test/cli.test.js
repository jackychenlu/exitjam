import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { main } from '../src/cli.js'

async function run(...argv) {
  const out = [], err = []
  const code = await main(argv, { out: (s) => out.push(s), err: (s) => err.push(s) })
  return { code, out: out.join('\n'), err: err.join('\n') }
}

test('help and presets', async () => {
  const h = await run('--help')
  assert.equal(h.code, 0)
  assert.match(h.out, /Illustrative only/)
  const p = await run('presets')
  assert.match(p.out, /hall4\s+Hall, 4 doors/)
})

test('runs a text file venue', async () => {
  const r = await run('run', new URL('../examples/small-shop.txt', import.meta.url).pathname)
  assert.equal(r.code, 0, r.err)
  assert.match(r.out, /Small shop: 60 people/)
  assert.match(r.out, /All out after \d+:\d\d/)
  assert.match(r.out, /Not for fire safety/)
})

test('compares two venues and says which empties sooner', async () => {
  const r = await run('compare', 'hall4', 'hall6', '--people', '800')
  assert.equal(r.code, 0, r.err)
  assert.match(r.out, /B empties \d+:\d\d sooner/)
})

test('JSON output', async () => {
  const r = await run('run', 'bottleneck', '--json')
  const j = JSON.parse(r.out)
  assert.equal(j.placed, 250)
  assert.equal(j.out, 250)
})

test('makes a clip', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'exitjam-'))
  const file = join(dir, 'c.gif')
  const r = await run('clip', 'bottleneck', '-o', file, '--every', '5')
  assert.equal(r.code, 0, r.err)
  assert.equal(readFileSync(file).subarray(0, 6).toString(), 'GIF89a')
})

test('errors are short and set the exit code', async () => {
  assert.equal((await run('run')).code, 1)
  assert.match((await run('run', 'no-such-file.txt')).err, /no such file/i)
  assert.match((await run('clip', 'hall4')).err, /-o/)
  assert.match((await run('fly')).err, /Unknown command/)
})
