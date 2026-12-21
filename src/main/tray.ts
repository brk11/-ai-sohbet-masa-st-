import { app, globalShortcut, Menu, Tray } from 'electron'
import path from 'node:path'
import type { AppContext } from './appContext'

export function setupTray(ctx: AppContext): void {
  const iconPath = path.join(__dirname, '../assets/tray.png')
  let tray: Tray | null = null
  try {
    tray = new Tray(iconPath)
  } catch (err) {
    console.error('[tray] sistem tepsisi oluşturulamadı:', err)
    return
  }
  ctx.state.tray = tray
  tray.setToolTip('AI Sohbet')

  const showWindow = () => {
    const w = ctx.state.win
    if (w && !w.isDestroyed()) {
      if (w.isMinimized()) w.restore()
      w.show()
      w.focus()
    }
  }

  const menu = Menu.buildFromTemplate([
    { label: 'Pencereyi Göster', click: showWindow },
    {
      label: 'Yeni Sohbet',
      click: () => {
        showWindow()
        ctx.state.win?.webContents.send('ui:action', { type: 'new-chat' })
      },
    },
    {
      label: 'Bellek',
      click: () => {
        showWindow()
        ctx.state.win?.webContents.send('ui:action', { type: 'open-memory' })
      },
    },
    {
      label: 'Ayarlar',
      click: () => {
        showWindow()
        ctx.state.win?.webContents.send('ui:action', { type: 'open-settings' })
      },
    },
    { type: 'separator' },
    {
      label: 'Çık',
      click: () => {
        ctx.state.isQuitting = true
        app.quit()
      },
    },
  ])
  tray.setContextMenu(menu)
  tray.on('click', showWindow)

  try {
    const ok = globalShortcut.register('Control+Shift+Space', () => {
      const w = ctx.state.win
      if (!w || w.isDestroyed()) return showWindow()
      if (w.isVisible() && w.isFocused()) {
        if (ctx.settings.info().minimizeToTray) w.hide()
      } else {
        showWindow()
      }
    })
    if (!ok) console.warn('[tray] Ctrl+Shift+Space kısayolu kaydedilemedi (başka bir uygulama kullanıyor olabilir).')
  } catch (err) {
    console.error('[tray] kısayol hatası:', err)
  }
}

export function teardownTray(ctx: AppContext): void {
  try {
    globalShortcut.unregisterAll()
  } catch {
    /* yoksay */
  }
  try {
    ctx.state.tray?.destroy()
  } catch {
    /* yoksay */
  }
  ctx.state.tray = null
}
