import { useState } from 'react'
import { useApp } from '../store'
import { IconDownload, IconEdit, IconFolder, IconMoon, IconSun } from './Icons'
import { MenuPopover } from './MenuPopover'

export function ChatHeader() {
  const currentChatId = useApp((s) => s.currentChatId)
  const chat = useApp((s) => s.chats.find((c) => c.id === s.currentChatId) ?? null)
  const folder = useApp(
    (s) => (chat?.folderId ? s.folders.find((f) => f.id === chat.folderId) ?? null : null),
  )
  const theme = useApp((s) => s.settings?.theme ?? 'dark')
  const streaming = useApp((s) => s.streaming)
  const backgroundStreams = useApp((s) => s.backgroundStreams.length)
  const store = useApp.getState
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)

  if (!currentChatId || !chat) return null

  const save = () => {
    if (value.trim()) void store().renameChat(chat.id, value.trim())
    setEditing(false)
  }

  return (
    <header className="flex items-center gap-2 border-b border-zinc-200 px-4 py-2.5 dark:border-zinc-800">
      {editing ? (
        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save()
            if (e.key === 'Escape') setEditing(false)
          }}
          onBlur={save}
          className="min-w-0 flex-1 rounded-lg border border-indigo-400 bg-white px-2 py-1 text-sm font-medium outline-none dark:bg-zinc-900"
        />
      ) : (
        <button
          onClick={() => {
            setValue(chat.title)
            setEditing(true)
          }}
          className="min-w-0 flex-1 truncate text-left text-sm font-semibold hover:text-indigo-500"
          title="Başlığı düzenlemek için tıklayın"
        >
          {chat.title}
          <IconEdit width={12} height={12} className="ml-2 inline text-zinc-400" />
        </button>
      )}
      {folder && (
        <span className="flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-700 dark:bg-amber-500/15 dark:text-amber-400">
          <IconFolder width={11} height={11} /> {folder.name}
        </span>
      )}
      {(streaming || backgroundStreams > 0) && (
        <span className="shrink-0 text-[11px] text-indigo-400">
          {streaming ? 'yanıtlıyor...' : 'arka planda yanıtlanıyor'}
        </span>
      )}
      <button
        onClick={() => void store().saveSettings({ theme: theme === 'dark' ? 'light' : 'dark' })}
        className="shrink-0 rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800"
        title={theme === 'dark' ? 'Açık temaya geç' : 'Koyu temaya geç'}
      >
        {theme === 'dark' ? <IconSun /> : <IconMoon />}
      </button>
      <div className="relative shrink-0">
        <button
          onClick={() => setMenuOpen(true)}
          className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800"
          title="Sohbeti dışa aktar"
        >
          <IconDownload />
        </button>
        {menuOpen && (
          <MenuPopover
            className="right-0 top-8"
            onClose={() => setMenuOpen(false)}
            items={[
              {
                label: 'Markdown (.md)',
                icon: <IconDownload />,
                onClick: () => void store().exportChat(chat.id, 'md'),
              },
              {
                label: 'JSON (.json)',
                icon: <IconDownload />,
                onClick: () => void store().exportChat(chat.id, 'json'),
              },
            ]}
          />
        )}
      </div>
    </header>
  )
}
