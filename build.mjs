// Puts everything into one file, exitjam.html, that opens straight from disk.
// With --serve it also shows it at http://localhost:8080.
import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'

export async function makePage() {
  const entry = new URL('src/page.js', import.meta.url).pathname
  const { outputFiles } = await build({ entryPoints: [entry], bundle: true, format: 'iife', target: 'es2022', charset: 'utf8', write: false, minify: true })
  const script = outputFiles[0].text.replaceAll('</script', '<\\/script')
  return readFileSync(new URL('src/index.html', import.meta.url), 'utf8').replace('<!-- script -->', () => `<script>\n${script}</script>`)
}

if (process.argv[1] === import.meta.filename) {
  const html = await makePage()
  if (process.argv.includes('--check')) {
    const old = readFileSync(new URL('exitjam.html', import.meta.url), 'utf8')
    if (old !== html) { console.error('exitjam.html is older than src/. Run npm run build.'); process.exit(1) }
    console.log('exitjam.html is up to date')
  } else {
    writeFileSync(new URL('exitjam.html', import.meta.url), html)
    console.log(`exitjam.html, ${Math.round(html.length / 1024)} KB`)
  }
  if (process.argv.includes('--serve')) {
    createServer(async (_, res) => res.setHeader('content-type', 'text/html; charset=utf-8').end(await makePage())).listen(8080, () => console.log('http://localhost:8080'))
  }
}
