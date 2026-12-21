import { useEffect } from 'react'
import { useApp } from './store'
import { Sidebar } from './components/Sidebar'
import { ChatView } from './components/ChatView'
import { EmptyState } from './components/EmptyState'
import { SettingsDialog } from './components/SettingsDialog'
import { MemoryPage } from './components/MemoryPage'
import { SearchOverlay } from './components/SearchOverlay'
import { DropOverlay } from './components/DropOverlay'
import { Toasts } from './components/Toasts'
import { ConfirmDialog } from './components/ConfirmDialog'

let bootstrapped = false

export default function App() {
  const ready = useApp((s) => s.ready)
  const currentChatId = useApp((s) => s.currentChatId)

  useEffect(() => {
    if (bootstrapped) return
    bootstrapped = true
    void useApp.getState().init()
    const offChat = window.api.onChatEvent((e) => useApp.getState().handleChatEvent(e))
    const offUi = window.api.onUiAction((a) => {
      const s = useApp.getState()
      if (a.type === 'new-chat') void s.newChat()
      else if (a.type === 'open-settings') s.setSettingsOpen(true)
      else if (a.type === 'open-memory') s.setMemoryOpen(true)
    })
    return () => {
      offChat()
      offUi()
    }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useApp.getState()
      const ctrl = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      if (ctrl && key === 'n') {
        e.preventDefault()
        void s.newChat()
      } else if (ctrl && key === 'k') {
        e.preventDefault()
        s.setSearchOpen(true)
      } else if (ctrl && e.key === ',') {
        e.preventDefault()
        s.setSettingsOpen(true)
      } else if (e.key === 'Escape') {
        if (s.confirmState) s.closeConfirm()
        else if (s.searchOpen) s.setSearchOpen(false)
        else if (s.settingsOpen) s.setSettingsOpen(false)
        else if (s.memoryOpen) s.setMemoryOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!ready) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-zinc-400">
        Yükleniyor...
      </div>
    )
  }

  return (
    <div className="flex h-full">
      <Sidebar />
      {currentChatId ? <ChatView /> : <EmptyState />}
      <SettingsDialog />
      <MemoryPage />
      <SearchOverlay />
      <DropOverlay />
      <ConfirmDialog />
      <Toasts />
    </div>
  )
}
