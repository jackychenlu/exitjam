// A small animated GIF writer. Frames are added one at a time and compressed straight away,
// so a long recording does not keep every picture in memory.

export class GifWriter {
  constructor(w, h, palette, { loop = 0 } = {}) {
    if (!(w > 0 && h > 0 && w < 65536 && h < 65536)) throw new Error('Bad size')
    let bits = 1
    while (1 << bits < palette.length) bits++
    this.w = w; this.h = h; this.bits = Math.max(2, bits)
    this.chunks = []
    this.size = 0
    const head = [...'GIF89a'].map((c) => c.charCodeAt(0))
    head.push(w & 255, w >> 8, h & 255, h >> 8, 0x80 | 0x70 | (this.bits - 1), 0, 0)
    for (let i = 0; i < 1 << this.bits; i++) {
      const c = palette[i] ?? [0, 0, 0]
      head.push(c[0], c[1], c[2])
    }
    // Loop forever (0) or a number of times.
    head.push(0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, loop & 255, loop >> 8, 0)
    this.push(head)
    this.frames = 0
  }

  push(bytes) {
    const a = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes)
    this.chunks.push(a)
    this.size += a.length
  }

  // px: indexes into the palette, w*h of them. delay in hundredths of a second.
  encode(px, delay = 10) {
    const { w, h } = this
    if (px.length !== w * h) throw new Error('Frame size does not match')
    return Uint8Array.from([
      0x21, 0xf9, 4, 0, delay & 255, (delay >> 8) & 255, 0, 0,
      0x2c, 0, 0, 0, 0, w & 255, w >> 8, h & 255, h >> 8, 0,
      this.bits, ...lzw(px, this.bits),
    ])
  }

  add(px, delay = 10) {
    this.push(this.encode(px, delay))
    this.frames++
  }

  // The whole file so far, plus any extra encoded frames, without changing this writer.
  bytes(extra = []) {
    const parts = [...this.chunks, ...extra, Uint8Array.of(0x3b)]
    const out = new Uint8Array(parts.reduce((a, c) => a + c.length, 0))
    let o = 0
    for (const c of parts) { out.set(c, o); o += c.length }
    return out
  }

  finish() {
    return this.bytes()
  }
}

function lzw(px, minSize) {
  const clear = 1 << minSize, eoi = clear + 1
  const out = []
  let block = new Uint8Array(255), bl = 0
  let cur = 0, shift = 0
  let size = minSize + 1, next = eoi + 1
  let table = new Map()
  const emit = (code) => {
    cur |= code << shift
    shift += size
    while (shift >= 8) {
      block[bl++] = cur & 255
      if (bl === 255) { out.push(255, ...block); bl = 0 }
      cur >>>= 8
      shift -= 8
    }
  }
  emit(clear)
  let prefix = px[0]
  for (let i = 1; i < px.length; i++) {
    const k = px[i]
    const key = (prefix << 8) | k
    const found = table.get(key)
    if (found !== undefined) { prefix = found; continue }
    emit(prefix)
    if (next === 4096) {
      emit(clear)
      next = eoi + 1
      size = minSize + 1
      table = new Map()
    } else {
      if (next >= 1 << size) size++
      table.set(key, next++)
    }
    prefix = k
  }
  emit(prefix)
  emit(eoi)
  if (shift > 0) { block[bl++] = cur & 255; if (bl === 255) { out.push(255, ...block); bl = 0 } }
  if (bl) out.push(bl, ...block.subarray(0, bl))
  out.push(0)
  return out
}
