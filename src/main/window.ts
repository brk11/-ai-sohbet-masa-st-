import { BrowserWindow, Menu, screen } from 'electron'
import path from 'node:path'
import type { AppContext } from './appContext'

let saveTimer: NodeJS.Timeout | null = null

export function createWindow(ctx: AppContext): BrowserWindow {
  const bounds = ctx.store.settings.getWindowBounds()

  const opts: Electron.BrowserWindowConstructorOptions = {
    width: bounds?.width ?? 1180,
    height: bounds?.height ?? 780,
    minWidth: 940,
    minHeight: 600,
    show: false,
    backgroundColor: '#09090b',
    autoHideMenuBar: true,
    title: 'AI Sohbet',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  }
  if (bounds && !bounds.isMaximized && typeof bounds.x === 'number' && typeof bounds.y === 'number') {
    const visible = screen.getAllDisplays().some(
      (d) =>
        bounds.x! >= d.workArea.x - 40 &&
        bounds.x! < d.workArea.x + d.workArea.width &&
        bounds.y! >= d.workArea.y - 40 &&
        bounds.y! < d.workArea.y + d.workArea.height,
    )
    if (visible) {
      opts.x = bounds.x
      opts.y = bounds.y
    }
  }

  const win = new BrowserWindow(opts)
  ctx.state.win = win
  Menu.setApplicationMenu(null)

  win.once('ready-to-show', () => {
    if (bounds?.isMaximized) win.maximize()
    win.show()
  })

  const saveBounds = () => {
    try {
      if (!win.isDestroyed()) {
        ctx.store.settings.setWindowBounds({ ...win.getBounds(), isMaximized: win.isMaximized() })
      }
    } catch {
      /* yoksay */
    }
  }
  const debouncedSave = () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(saveBounds, 400)
  }
  win.on('resize', debouncedSave)
  win.on('move', debouncedSave)

  win.on('close', (e) => {
    saveBounds()
    const minimizeToTray = ctx.settings.info().minimizeToTray
    if (minimizeToTray && !ctx.state.isQuitting) {
      e.preventDefault()
      win.hide()
    }
  })

  win.on('closed', () => {
    ctx.state.win = null
  })

  const devUrl = process.env.VITE_DEV_SERVER_URL
  if (devUrl) {
    win.loadURL(devUrl)
    win.webContents.on('before-input-event', (_e, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') win.webContents.toggleDevTools()
    })
  } else {
    win.loadFile(path.join(__dirname, '../../renderer/index.html'))
  }

  // Sürükle-bırak vb. durumlarda pencerenin dosyaya/navigasyona gitmesini engelle
  win.webContents.on('will-navigate', (e) => {
    e.preventDefault()
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  return win
}
