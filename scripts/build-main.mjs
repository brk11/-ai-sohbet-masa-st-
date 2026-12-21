import { build } from 'esbuild'
import { cpSync, mkdirSync, readdirSync } from 'node:fs'
import path from 'node:path'

const root = process.cwd()

mkdirSync(path.join(root, 'dist/electron/main'), { recursive: true })
mkdirSync(path.join(root, 'dist/electron/preload'), { recursive: true })
mkdirSync(path.join(root, 'dist/electron/tools'), { recursive: true })
mkdirSync(path.join(root, 'dist/electron/assets'), { recursive: true })

// Ana süreç paketi
await build({
  entryPoints: [path.join(root, 'src/main/index.ts')],
  outfile: path.join(root, 'dist/electron/main/index.js'),
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: false,
  external: ['electron', 'better-sqlite3'],
  logLevel: 'warning',
})

// Preload paketi
await build({
  entryPoints: [path.join(root, 'src/preload/index.ts')],
  outfile: path.join(root, 'dist/electron/preload/index.js'),
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: false,
  external: ['electron'],
  logLevel: 'warning',
})

// Araçlar: her dosya ayrı derlenir (çalışma anında kayıt defteri klasörü tarar)
const skip = new Set(['types.ts', 'registry.ts', 'memoryTool.ts'])
const toolsDir = path.join(root, 'src/main/tools')
for (const f of readdirSync(toolsDir)) {
  if (!f.endsWith('.ts') || skip.has(f)) continue
  await build({
    entryPoints: [path.join(toolsDir, f)],
    outfile: path.join(root, 'dist/electron/tools', f.replace(/\.ts$/, '.js')),
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    sourcemap: false,
    logLevel: 'warning',
  })
}

// Tepsi ikonu
try {
  cpSync(path.join(root, 'build/tray.png'), path.join(root, 'dist/electron/assets/tray.png'))
} catch (err) {
  console.warn('[build-main] tray.png kopyalanamadı:', err?.message ?? err)
}

console.log('[build-main] ana süreç, preload ve araçlar derlendi.')
