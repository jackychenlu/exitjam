// The command line: run a venue, compare two, make a clip, or check the model against published numbers.
import { readFileSync, writeFileSync } from 'node:fs'
import { parse, toText } from './layout.js'
import { PRESETS } from './presets.js'
import { createSim } from './sim.js'
import { recordAll } from './clip.js'
import { clock } from './render.js'
import { bottleneckFlow, insideWalls, rimea1, speed } from './check.js'

const HELP = `exitjam: draw a venue, fill it with people, and see which door jams first.
Results are illustrative only. This is not a tool for fire safety or evacuation design.

  exitjam run <venue> [options]            run one venue and print what happened
  exitjam compare <venue-a> <venue-b>       run two venues with the same crowd
  exitjam clip <venue-a> [venue-b] -o x.gif record a short animated GIF
  exitjam check                             compare the model with published measurements
  exitjam presets                           list the ready-made venues
  exitjam show <venue>                      print a venue as text

A venue is a preset name or a text file (see docs/venue-format.md).

Options:
  --people N        how many people (default: the venue's own number, or 10000)
  --seed N          which random crowd (default 1)
  --avoid-queues    people switch to a less crowded door (default: nearest door)
  --jam N           people per square metre that counts as jammed (default 3)
  --every S         clip: simulated seconds between frames (default 2)
  --ppm N           clip: pixels per metre (default 3)
  --json            print the result as JSON`

function args(list) {
  const o = { _: [] }
  for (let i = 0; i < list.length; i++) {
    const a = list[i]
    if (a === '--avoid-queues' || a === '--json' || a === '-h' || a === '--help') o[a.replace(/^-+/, '')] = true
    else if (a === '-o') o.o = list[++i]
    else if (a.startsWith('--')) o[a.slice(2)] = list[++i]
    else o._.push(a)
  }
  return o
}

function venue(name) {
  if (PRESETS[name]) return PRESETS[name].make()
  const l = parse(readFileSync(name, 'utf8'))
  if (!l.name) l.name = name.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '')
  return l
}

function simOptions(o) {
  const s = {}
  if (o.people != null) s.people = Number(o.people)
  if (o.seed != null) s.seed = Number(o.seed)
  if (o['avoid-queues']) s.avoidQueues = true
  if (o.jam != null) s.jamDensity = Number(o.jam)
  return s
}

export function describe(r) {
  const lines = [`${r.name || 'Venue'}: ${r.placed} people${r.placed < r.asked ? ` (only ${r.placed} of ${r.asked} fit in the start area)` : ''}`]
  if (r.noWay) lines.push(`  ${r.noWay} people have no way to any exit.`)
  if (r.allOut) lines.push(`  All out after ${clock(r.t100)}. Half were out at ${clock(r.t50)}, 95% at ${clock(r.t95)}.`)
  else lines.push(`  Not everyone got out: ${r.out} left in ${clock(r.time)}${r.stuck ? `, ${r.stuck} stuck` : ''}.`)
  if (r.firstJam) lines.push(`  Door ${r.firstJam.door} jams first, at ${clock(r.firstJam.at)}. Door ${r.longestJam.door} stays jammed longest, ${clock(r.longestJam.seconds)} in all.`)
  else lines.push('  No door jammed.')
  lines.push('  door  width   people  last out  jammed   flow')
  for (const d of r.doors)
    lines.push(`  ${d.name.padEnd(5)} ${(d.width.toFixed(2) + ' m').padEnd(7)} ${String(d.out).padEnd(7)} ${(d.lastOut == null ? '-' : clock(d.lastOut)).padEnd(9)} ${(d.jammedFor ? clock(d.jammedFor) : '-').padEnd(8)} ${d.flow == null ? '-' : d.flow.toFixed(1) + '/s'}`)
  return lines.join('\n')
}

export async function main(argv, io) {
  const o = args(argv)
  const [cmd, ...rest] = o._
  try {
    if (!cmd || o.h || o.help) { io.out(HELP); return o.h || o.help ? 0 : 1 }
    if (cmd === 'presets') {
      for (const [k, p] of Object.entries(PRESETS)) io.out(`${k.padEnd(12)} ${p.title.en}`)
      return 0
    }
    if (cmd === 'show') { io.out(toText(venue(rest[0]))); return 0 }
    if (cmd === 'run' || cmd === 'compare') {
      const names = cmd === 'run' ? rest.slice(0, 1) : rest.slice(0, 2)
      if (!names.length || (cmd === 'compare' && names.length < 2)) throw new Error(cmd === 'run' ? 'Which venue?' : 'Give two venues')
      const reports = names.map((n) => createSim(venue(n), simOptions(o)).run().report())
      if (o.json) io.out(JSON.stringify(cmd === 'run' ? reports[0] : reports, null, 2))
      else {
        io.out(reports.map(describe).join('\n\n'))
        if (reports.length === 2 && reports.every((r) => r.allOut)) {
          const [a, b] = reports
          const faster = a.t100 <= b.t100 ? a : b, slower = faster === a ? b : a
          io.out(`\n${faster === a ? 'A' : 'B'} empties ${clock(slower.t100 - faster.t100)} sooner.`)
        }
        io.out('\nIllustrative only. Not for fire safety or evacuation design.')
      }
      return 0
    }
    if (cmd === 'clip') {
      if (!rest.length) throw new Error('Which venue?')
      if (!o.o) throw new Error('Say where to save the clip with -o file.gif')
      const panels = rest.slice(0, 2).map((n, i) => {
        const layout = venue(n)
        return { layout, sim: createSim(layout, simOptions(o)), label: String.fromCharCode(65 + i) }
      })
      const bytes = recordAll(panels, { every: Number(o.every ?? 2), ppm: Number(o.ppm ?? 3) })
      writeFileSync(o.o, bytes)
      io.out(`${o.o}: ${Math.round(bytes.length / 1024)} KB`)
      return 0
    }
    if (cmd === 'check') {
      const r1 = rimea1()
      io.out(`RiMEA test 1, one person walking 40 m at 1.33 m/s: ${r1.seconds} s (accepted: ${r1.low} to ${r1.high} s)`)
      io.out('Bottleneck 2 m long, 250 people, 6 crowds each. Liddle, Seyfried et al. 2009 measured 1.9 people per metre per second.')
      for (const b of [1, 1.2, 1.6, 2, 2.5]) {
        const f = bottleneckFlow(b)
        io.out(`  ${b.toFixed(1)} m wide: ${f.perMetre.toFixed(2)} per metre per second (${f.low.toFixed(2)} to ${f.high.toFixed(2)})`)
      }
      const w = insideWalls()
      io.out(`Concert venue, 3000 people: at most ${w.worst} found inside a wall at any moment; ${w.out} of ${w.placed} got out.`)
      const s = speed()
      io.out(`Speed: ${s.people} people, first ${s.simulated} s (the most crowded part) took ${s.wall.toFixed(1)} s, ${s.timesRealTime.toFixed(1)} times real time.`)
      return 0
    }
    throw new Error(`Unknown command "${cmd}". Try exitjam --help`)
  } catch (e) {
    io.err(e.message)
    return 1
  }
}
