import { app, dialog } from 'electron'
import { createContext, type AppContext } from './appContext'
import { createWindow } from './window'
import { setupTray, teardownTray } from './tray'
import { registerIpc } from './ipc'

let ctx: AppContext | null = null

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.setAppUserModelId('com.zai.aisohbet')
  ;(global as any).__appVersion = app.getVersion()

  app.on('second-instance', () => {
    const w = ctx?.state.win
    if (w && !w.isDestroyed()) {
      if (w.isMinimized()) w.restore()
      w.show()
      w.focus()
    }
  })

  app.whenReady().then(async () => {
    try {
      ctx = createContext()
    } catch (err: any) {
      dialog.showErrorBox(
        'Veritabanı hatası',
        'Uygulama veritabanı açılamadı:\n' + (err?.message ?? String(err)),
      )
      app.exit(1)
      return
    }

    const win = createWindow(ctx)
    registerIpc(ctx)
    setupTray(ctx)

    if (process.argv.includes('--ci')) {
      console.log('MAIN_BOOT_OK')
      win.webContents.on('did-finish-load', () => {
        setTimeout(() => {
          console.log('SMOKE_OK')
          ctx!.state.isQuitting = true
          app.exit(0)
        }, 1500)
      })
      win.webContents.on('did-fail-load', (_e, code, desc, url) => {
        console.log('DID_FAIL_LOAD', code, desc, url)
      })
    }
  })

  app.on('window-all-closed', () => {
    if (!ctx || !ctx.settings.info().minimizeToTray) app.quit()
  })

  app.on('before-quit', () => {
    if (ctx) ctx.state.isQuitting = true
  })

  app.on('will-quit', () => {
    if (ctx) {
      teardownTray(ctx)
      ctx.store.close()
    }
  })

  process.on('uncaughtException', (err) => {
    console.error('[main] yakalanmayan hata:', err)
  })
}
