import { build } from 'esbuild'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import electronPath from 'electron'

const root = process.cwd()
// Paket proje içinde derlenmeli ki better-sqlite3 çözümlenebilsin
const outDir = mkdtempSync(path.join(root, '.test-out-'))
const bundle = path.join(outDir, 'test.cjs')

await build({
  entryPoints: [path.join(root, 'scripts/test-entry.ts')],
  outfile: bundle,
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  external: ['better-sqlite3', 'electron'],
  sourcemap: false,
  logLevel: 'warning',
})

const toolsDir = path.join(outDir, 'tools')
mkdirSync(toolsDir, { recursive: true })
const skip = new Set(['types.ts', 'registry.ts', 'memoryTool.ts'])
for (const f of readdirSync(path.join(root, 'src/main/tools'))) {
  if (!f.endsWith('.ts') || skip.has(f)) continue
  await build({
    entryPoints: [path.join(root, 'src/main/tools', f)],
    outfile: path.join(toolsDir, f.replace(/\.ts$/, '.js')),
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    logLevel: 'silent',
  })
}

// better-sqlite3, electron-builder install-app-deps ile Electron ABI'sine derlenir.
// Bu yüzden testi Electron'un kendi Node runtime'ı altında çalıştır (ELECTRON_RUN_AS_NODE).
const runAsNode = { ...process.env, ELECTRON_RUN_AS_NODE: '1', TOOLS_DIR: toolsDir }
const bin = existsSync(String(electronPath)) ? String(electronPath) : process.execPath
const res = spawnSync(bin, [bundle], {
  stdio: 'inherit',
  env: runAsNode,
})
try {
  rmSync(outDir, { recursive: true, force: true })
} catch {
  /* yoksay */
}
process.exit(res.status ?? 1)
