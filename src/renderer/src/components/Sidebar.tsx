import { useState } from 'react'
import { useApp } from '../store'
import { cn, dateShort } from '../lib/util'
import type { ChatMeta, Folder } from '../../../shared/types'
import {
  IconChevronDown,
  IconChevronRight,
  IconDatabase,
  IconDownload,
  IconEdit,
  IconFolder,
  IconMessage,
  IconMoreVertical,
  IconPin,
  IconPlus,
  IconSearch,
  IconSettings,
  IconTrash,
  IconUpload,
} from './Icons'
import { MenuPopover } from './MenuPopover'

export function Sidebar() {
  const chats = useApp((s) => s.chats)
  const folders = useApp((s) => s.folders)
  const currentChatId = useApp((s) => s.currentChatId)
  const query = useApp((s) => s.sidebarQuery)
  const setQuery = useApp((s) => s.setSidebarQuery)
  const store = useApp.getState

  const [openFolders, setOpenFolders] = useState<Record<string, boolean>>({})
  const [creatingFolder, setCreatingFolder] = useState(false)
  const [folderName, setFolderName] = useState('')
  const [folderMenu, setFolderMenu] = useState<string | null>(null)
  const [folderPromptEdit, setFolderPromptEdit] = useState<Folder | null>(null)
  const [folderPromptText, setFolderPromptText] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameVal, setRenameVal] = useState('')
  const [chatMenu, setChatMenu] = useState<string | null>(null)
  const [moveMenuFor, setMoveMenuFor] = useState<string | null>(null)

  const q = query.trim().toLocaleLowerCase('tr')
  const filtered = q ? chats.filter((c) => c.title.toLocaleLowerCase('tr').includes(q)) : chats
  const pinned = filtered.filter((c) => c.pinned)
  const loose = filtered.filter((c) => !c.folderId && !c.pinned)

  const submitFolder = () => {
    const name = folderName.trim()
    if (name) void store().createFolder(name)
    setFolderName('')
    setCreatingFolder(false)
  }

  const startRename = (c: ChatMeta) => {
    setRenaming(c.id)
    setRenameVal(c.title)
  }

  const saveRename = () => {
    if (renaming && renameVal.trim()) void store().renameChat(renaming, renameVal.trim())
    setRenaming(null)
  }

  const askDeleteChat = (c: ChatMeta) => {
    store().confirm({
      title: 'Sohbeti Sil',
      message: `"${c.title}" sohbeti ve tüm mesajları kalıcı olarak silinecek. Devam edilsin mi?`,
      confirmText: 'Sil',
      danger: true,
      onConfirm: () => void store().deleteChat(c.id),
    })
  }

  const askDeleteFolder = (f: Folder) => {
    store().confirm({
      title: 'Klasörü Sil',
      message: `"${f.name}" klasörü silinecek. İçindeki sohbetler ana listeye taşınacak. Devam edilsin mi?`,
      confirmText: 'Sil',
      danger: true,
      onConfirm: () => void store().deleteFolder(f.id),
    })
  }

  const chatMenuItems = (c: ChatMeta) => {
    const s = store()
    const items: any[] = [
      {
        label: 'Yeniden Adlandır',
        icon: <IconEdit />,
        onClick: () => startRename(c),
      },
      {
        label: c.pinned ? 'Sabitlemeyi Kaldır' : 'Sabitle',
        icon: <IconPin />,
        onClick: () => void s.pinChat(c.id, !c.pinned),
      },
      {
        label: 'Klasöre Taşı',
        icon: <IconFolder />,
        onClick: () => setMoveMenuFor(c.id),
      },
      'sep' as const,
      {
        label: 'Markdown Dışa Aktar',
        icon: <IconDownload />,
        onClick: () => void s.exportChat(c.id, 'md'),
      },
      {
        label: 'JSON Dışa Aktar',
        icon: <IconDownload />,
        onClick: () => void s.exportChat(c.id, 'json'),
      },
      'sep' as const,
      { label: 'Sil', icon: <IconTrash />, danger: true, onClick: () => askDeleteChat(c) },
    ]
    return items
  }

  return (
    <aside className="flex h-full w-[280px] flex-col border-r border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/50">
      {/* Üst kısım */}
      <div className="flex items-center gap-1.5 px-3 py-3">
        <button
          onClick={() => void store().newChat()}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-indigo-500"
          title="Yeni Sohbet (Ctrl+N)"
        >
          <IconPlus /> Yeni Sohbet
        </button>
        <button
          onClick={() => store().setSearchOpen(true)}
          className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800"
          title="Tüm sohbetlerde ara (Ctrl+K)"
        >
          <IconSearch />
        </button>
        <button
          onClick={() => store().setSettingsOpen(true)}
          className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800"
          title="Ayarlar (Ctrl+,)"
        >
          <IconSettings />
        </button>
      </div>

      {/* Yerel arama */}
      <div className="px-3 pb-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Sohbet listesinde ara..."
          className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm outline-none placeholder:text-zinc-400 focus:border-indigo-400 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <p className="mt-1 px-1 text-[11px] text-zinc-400">
          Tüm sohbetlerde tam metin arama: Ctrl+K
        </p>
      </div>

      {/* Liste */}
      <div className="flex-1 overflow-y-auto px-2 pb-2">
        {/* Sabitlenenler */}
        {pinned.length > 0 && (
          <div className="mb-2">
            <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
              Sabitlenenler
            </div>
            {pinned.map((c) => (
              <ChatRow
                key={c.id}
                chat={c}
                active={c.id === currentChatId}
                renaming={renaming === c.id}
                renameVal={renameVal}
                setRenameVal={setRenameVal}
                saveRename={saveRename}
                cancelRename={() => setRenaming(null)}
                menuOpen={chatMenu === c.id}
                setMenuOpen={(v) => setChatMenu(v ? c.id : null)}
                menuItems={chatMenuItems(c)}
                moveMenuOpen={moveMenuFor === c.id}
                setMoveMenuOpen={(v) => setMoveMenuFor(v ? c.id : null)}
                onOpen={() => void store().openChat(c.id)}
              />
            ))}
          </div>
        )}

        {/* Klasörler */}
        <div className="mb-2">
          <div className="flex items-center justify-between px-2 py-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">Klasörler</span>
            <button
              onClick={() => setCreatingFolder(true)}
              className="text-zinc-400 hover:text-indigo-500"
              title="Yeni klasör"
            >
              <IconPlus width={14} height={14} />
            </button>
          </div>
          {creatingFolder && (
            <input
              autoFocus
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitFolder()
                if (e.key === 'Escape') {
                  setCreatingFolder(false)
                  setFolderName('')
                }
              }}
              onBlur={submitFolder}
              placeholder="Klasör adı + Enter"
              className="mb-1 w-full rounded-lg border border-indigo-400 bg-white px-2.5 py-1.5 text-sm outline-none dark:bg-zinc-900"
            />
          )}
          {folders.map((f) => {
            const list = filtered.filter((c) => c.folderId === f.id && !c.pinned)
            const open = openFolders[f.id] ?? false
            return (
              <div key={f.id}>
                <div
                  className={cn(
                    'group flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70',
                    openFolders[f.id] && 'font-medium',
                  )}
                  onClick={() => setOpenFolders((s) => ({ ...s, [f.id]: !open }))}
                >
                  {open ? (
                    <IconChevronDown width={14} height={14} className="shrink-0 text-zinc-400" />
                  ) : (
                    <IconChevronRight width={14} height={14} className="shrink-0 text-zinc-400" />
                  )}
                  <IconFolder width={15} height={15} className="shrink-0 text-amber-500" />
                  <span className="flex-1 truncate">{f.name}</span>
                  <span className="text-[11px] text-zinc-400">{list.length}</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      setFolderMenu(folderMenu === f.id ? null : f.id)
                    }}
                    className="opacity-0 group-hover:opacity-100"
                    title="Klasör menüsü"
                  >
                    <IconMoreVertical width={14} height={14} className="text-zinc-400" />
                  </button>
                  {folderMenu === f.id && (
                    <MenuPopover
                      className="right-2 top-8"
                      onClose={() => setFolderMenu(null)}
                      items={[
                        {
                          label: 'Sistem Promptu Düzenle',
                          icon: <IconEdit />,
                          onClick: () => {
                            setFolderPromptEdit(f)
                            setFolderPromptText(f.systemPrompt ?? '')
                          },
                        },
                        {
                          label: 'Yeniden Adlandır',
                          icon: <IconEdit />,
                          onClick: () => {
                            const name = window.prompt('Yeni klasör adı:', f.name)
                            if (name && name.trim()) void store().updateFolder(f.id, { name: name.trim() })
                          },
                        },
                        'sep',
                        { label: 'Klasörü Sil', icon: <IconTrash />, danger: true, onClick: () => askDeleteFolder(f) },
                      ]}
                    />
                  )}
                </div>
                {open && (
                  <div className="ml-4 border-l border-zinc-200 pl-1 dark:border-zinc-800">
                    {list.length === 0 && (
                      <div className="px-3 py-1.5 text-xs text-zinc-400">Sohbet yok</div>
                    )}
                    {list.map((c) => (
                      <ChatRow
                        key={c.id}
                        chat={c}
                        active={c.id === currentChatId}
                        renaming={renaming === c.id}
                        renameVal={renameVal}
                        setRenameVal={setRenameVal}
                        saveRename={saveRename}
                        cancelRename={() => setRenaming(null)}
                        menuOpen={chatMenu === c.id}
                        setMenuOpen={(v) => setChatMenu(v ? c.id : null)}
                        menuItems={chatMenuItems(c)}
                        moveMenuOpen={moveMenuFor === c.id}
                        setMoveMenuOpen={(v) => setMoveMenuFor(v ? c.id : null)}
                        onOpen={() => void store().openChat(c.id)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* Diğer sohbetler */}
        <div>
          <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
            Sohbetler
          </div>
          {loose.length === 0 && (
            <div className="px-3 py-2 text-xs text-zinc-400">
              {q ? 'Eşleşen sohbet yok.' : 'Henüz sohbet yok. Ctrl+N ile başlayın.'}
            </div>
          )}
          {loose.map((c) => (
            <ChatRow
              key={c.id}
              chat={c}
              active={c.id === currentChatId}
              renaming={renaming === c.id}
              renameVal={renameVal}
              setRenameVal={setRenameVal}
              saveRename={saveRename}
              cancelRename={() => setRenaming(null)}
              menuOpen={chatMenu === c.id}
              setMenuOpen={(v) => setChatMenu(v ? c.id : null)}
              menuItems={chatMenuItems(c)}
              moveMenuOpen={moveMenuFor === c.id}
              setMoveMenuOpen={(v) => setMoveMenuFor(v ? c.id : null)}
              onOpen={() => void store().openChat(c.id)}
            />
          ))}
        </div>
      </div>

      {/* Alt kısım */}
      <div className="border-t border-zinc-200 px-3 py-2.5 dark:border-zinc-800">
        <div className="flex items-center gap-2">
          <button
            onClick={() => store().setMemoryOpen(true)}
            className="flex flex-1 items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-zinc-600 hover:bg-zinc-200 dark:text-zinc-300 dark:hover:bg-zinc-800"
            title="Kalıcı bellek kayıtları"
          >
            <IconDatabase width={15} height={15} /> Bellek
          </button>
          <button
            onClick={() => void store().importChats()}
            className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800"
            title="JSON dosyasından sohbet içe aktar"
          >
            <IconUpload width={15} height={15} />
          </button>
        </div>
        <div className="mt-1 px-2.5 text-[11px] text-zinc-400">
          <IconMessage width={11} height={11} className="mr-1 inline" />
          {useApp.getState().settings?.model ?? ''}
        </div>
      </div>

      {/* Klasör promptu düzenleme penceresi */}
      {folderPromptEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onMouseDown={(e) => e.target === e.currentTarget && setFolderPromptEdit(null)}>
          <div className="w-[520px] rounded-xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
            <h3 className="mb-1 text-base font-semibold">
              {folderPromptEdit.name} — Klasör Sistem Promptu
            </h3>
            <p className="mb-3 text-xs text-zinc-500">
              Bu klasördeki sohbetlerde sistem promptuna ek olarak kullanılır.
            </p>
            <textarea
              value={folderPromptText}
              onChange={(e) => setFolderPromptText(e.target.value)}
              rows={6}
              placeholder="Örn: Bu klasördeki konuşmalarda yalnızca teknik konulara odaklan ve kısa yanıt ver."
              className="w-full resize-none rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm outline-none focus:border-indigo-400 dark:border-zinc-700 dark:bg-zinc-800"
            />
            <div className="mt-3 flex justify-end gap-2">
              <button
                onClick={() => setFolderPromptEdit(null)}
                className="rounded-lg px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Vazgeç
              </button>
              <button
                onClick={() => {
                  void store().updateFolder(folderPromptEdit.id, {
                    systemPrompt: folderPromptText.trim() || null,
                  })
                  setFolderPromptEdit(null)
                  store().toast('success', 'Klasör promptu kaydedildi.')
                }}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-500"
              >
                Kaydet
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  )
}

function ChatRow({
  chat,
  active,
  renaming,
  renameVal,
  setRenameVal,
  saveRename,
  cancelRename,
  menuOpen,
  setMenuOpen,
  menuItems,
  moveMenuOpen,
  setMoveMenuOpen,
  onOpen,
}: {
  chat: ChatMeta
  active: boolean
  renaming: boolean
  renameVal: string
  setRenameVal: (v: string) => void
  saveRename: () => void
  cancelRename: () => void
  menuOpen: boolean
  setMenuOpen: (v: boolean) => void
  menuItems: any[]
  moveMenuOpen: boolean
  setMoveMenuOpen: (v: boolean) => void
  onOpen: () => void
}) {
  const folders = useApp((s) => s.folders)
  if (renaming) {
    return (
      <input
        autoFocus
        value={renameVal}
        onChange={(e) => setRenameVal(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') saveRename()
          if (e.key === 'Escape') cancelRename()
        }}
        onBlur={saveRename}
        className="my-0.5 w-full rounded-lg border border-indigo-400 bg-white px-2.5 py-1.5 text-sm outline-none dark:bg-zinc-900"
      />
    )
  }
  return (
    <div
      className={cn(
        'group relative flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm',
        active
          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
          : 'text-zinc-700 hover:bg-zinc-200/70 dark:text-zinc-300 dark:hover:bg-zinc-800/70',
      )}
      onClick={onOpen}
      title={`${chat.title} · ${dateShort(chat.updatedAt)}`}
    >
      <span className="flex-1 truncate">{chat.title}</span>
      {chat.pinned && <IconPin width={13} height={13} className="shrink-0 text-indigo-400" />}
      <button
        onClick={(e) => {
          e.stopPropagation()
          setMenuOpen(true)
        }}
        className="shrink-0 opacity-0 group-hover:opacity-100"
        title="Sohbet menüsü"
      >
        <IconMoreVertical width={15} height={15} />
      </button>
      {menuOpen && (
        <MenuPopover className="right-1 top-7" onClose={() => setMenuOpen(false)} items={menuItems} />
      )}
      {moveMenuOpen && (
        <MenuPopover
          className="right-1 top-7"
          onClose={() => setMoveMenuOpen(false)}
          items={[
            {
              label: 'Klasörden Çıkar',
              onClick: () => void useApp.getState().moveChat(chat.id, null),
            },
            ...folders
              .filter((f) => f.id !== chat.folderId)
              .map((f) => ({
                label: f.name,
                icon: <IconFolder />,
                onClick: () => void useApp.getState().moveChat(chat.id, f.id),
              })),
          ]}
        />
      )}
    </div>
  )
}
