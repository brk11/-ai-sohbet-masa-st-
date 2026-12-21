// Kurulu AI Sohbet uygulamasını kurulum ekranı olmadan yerinde günceller.
// Kullanım: npm run update
// 1) Açık uygulamayı kapatır 2) ön yüz + ana süreci derler
// 3) paketi release/win-unpacked içine üretir (kurulum dosyası oluşturmaz)
// 4) yeni app.asar dosyasını kurulu klasöre kopyalar 5) uygulamayı yeniden açar.
// Sohbetler ve ayarlar AppData\Roaming\AI Sohbet içinde kalır, etkilenmez.
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, existsSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const exeName = 'AI Sohbet.exe'
const installDir =
  process.env.AI_SOHBET_DIR || path.join(process.env.LOCALAPPDATA || '', 'Programs', 'AI Sohbet')
const installed = existsSync(path.join(installDir, exeName))
const unpackedDir = path.join(root, 'release', 'win-unpacked')

function step(title) {
  console.log(`\n[update] ${title}`)
}

function run(cmd, args, shell = false) {
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell })
  if (r.error) throw r.error
  if (r.status !== 0) process.exit(r.status ?? 1)
}

step('Açık uygulama kapatılıyor')
const kill = spawnSync('taskkill', ['/IM', exeName, '/T', '/F'])
if (kill.status === 0) console.log('[update] Uygulama kapatıldı.')
else console.log('[update] Açık uygulama yok.')

// Dosya kilidinin kalkması için kısa bekleme
Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 800)

step('Ön yüz derleniyor')
run('npm', ['run', 'build:renderer'], true)
step('Ana süreç derleniyor')
run('npm', ['run', 'build:main'], true)

step('Paket hazırlanıyor (kurulum dosyası oluşturulmaz)')
run('npx', ['electron-builder', '--win', 'nsis', '--dir'], true)

if (installed) {
  step(`Kurulu klasöre kopyalanıyor: ${installDir}`)
  const src = path.join(unpackedDir, 'resources')
  const dst = path.join(installDir, 'resources')
  if (!existsSync(src)) {
    console.error('[update] Hata: release/win-unpacked/resources bulunamadı.')
    process.exit(1)
  }
  cpSync(path.join(src, 'app.asar'), path.join(dst, 'app.asar'))
  const srcUnpacked = path.join(src, 'app.asar.unpacked')
  if (existsSync(srcUnpacked)) cpSync(srcUnpacked, path.join(dst, 'app.asar.unpacked'), { recursive: true })
  step('Uygulama yeniden açılıyor')
  spawn(path.join(installDir, exeName), [], { detached: true, stdio: 'ignore' }).unref()
} else {
  step('Kurulu kopya yok; paketlenmiş uygulama açılıyor')
  spawn(path.join(unpackedDir, exeName), [], { detached: true, stdio: 'ignore' }).unref()
}

console.log('\n[update] Tamamlandı. Güncel sürüm açıldı.')
