import { useEffect, useState } from 'react'
import { useApp } from '../store'
import { cn } from '../lib/util'
import { IconCheck, IconSearch, IconTrash, IconX } from './Icons'

export function MemoryPage() {
  const open = useApp((s) => s.memoryOpen)
  const close = useApp((s) => s.setMemoryOpen)
  const store = useApp.getState

  const [items, setItems] = useState<any[]>([])
  const [query, setQuery] = useState('')
  const [newContent, setNewContent] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingText, setEditingText] = useState('')

  const load = async (q?: string) => {
    try {
      setItems(await window.api.listMemories(q))
    } catch {
      /* yoksay */
    }
  }

  useEffect(() => {
    if (open) void load('')
    else setQuery('')
  }, [open])

  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => void load(query), 250)
    return () => clearTimeout(t)
  }, [query, open])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="flex h-[640px] w-[720px] flex-col rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3 dark:border-zinc-800">
          <div>
            <h2 className="text-lg font-bold">Kalıcı Bellek</h2>
            <p className="text-xs text-zinc-500">
              Onaylı kayıtlar yeni sohbetlerde sistem promptuna otomatik eklenir.
            </p>
          </div>
          <button
            onClick={() => close(false)}
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <IconX />
          </button>
        </div>

        <div className="flex gap-2 border-b border-zinc-200 px-5 py-3 dark:border-zinc-800">
          <div className="relative flex-1">
            <IconSearch
              width={14}
              height={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Bellek kayıtlarında ara..."
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-400 dark:border-zinc-700 dark:bg-zinc-800"
            />
          </div>
          <button
            onClick={() => {
              store().confirm({
                title: 'Tüm Belleği Sil',
                message: 'Tüm kalıcı bellek kayıtları kalıcı olarak silinecek. Devam edilsin mi?',
                confirmText: 'Tümünü Sil',
                danger: true,
                onConfirm: async () => {
                  await window.api.clearMemories()
                  await load(query)
                  store().toast('success', 'Tüm bellek kayıtları silindi.')
                },
              })
            }}
            className="rounded-lg bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-500"
          >
            Tümünü Sil
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3">
          {items.length === 0 && (
            <div className="py-8 text-center text-sm text-zinc-400">
              {query ? 'Eşleşen kayıt yok.' : 'Henüz bellek kaydı yok. Aşağıdan elle ekleyebilirsiniz.'}
            </div>
          )}
          <div className="space-y-2">
            {items.map((m) => (
              <div key={m.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-700">
                {editingId === m.id ? (
                  <>
                    <textarea
                      autoFocus
                      value={editingText}
                      onChange={(e) => setEditingText(e.target.value)}
                      rows={2}
                      className="w-full resize-y rounded-lg border border-indigo-400 bg-zinc-50 px-2 py-1.5 text-sm outline-none dark:bg-zinc-800"
                    />
                    <div className="mt-2 flex justify-end gap-2">
                      <button
                        onClick={() => setEditingId(null)}
                        className="rounded-lg px-2.5 py-1 text-sm text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      >
                        Vazgeç
                      </button>
                      <button
                        onClick={async () => {
                          if (editingText.trim()) {
                            await window.api.updateMemory(m.id, editingText.trim())
                            await load(query)
                          }
                          setEditingId(null)
                        }}
                        className="rounded-lg bg-indigo-600 px-2.5 py-1 text-sm text-white hover:bg-indigo-500"
                      >
                        Kaydet
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm">{m.content}</span>
                      <span
                        className={cn(
                          'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium',
                          m.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
                        )}
                      >
                        {m.status === 'approved' ? 'Onaylı' : 'Bekliyor'}
                      </span>
                    </div>
                    <div className="mt-1.5 flex gap-1">
                      {m.status === 'pending' && (
                        <button
                          onClick={async () => {
                            await window.api.approveMemory(m.id)
                            await load(query)
                          }}
                          className="flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-xs text-white hover:bg-emerald-500"
                        >
                          <IconCheck width={12} height={12} /> Onayla
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setEditingId(m.id)
                          setEditingText(m.content)
                        }}
                        className="rounded-md px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      >
                        Düzenle
                      </button>
                      <button
                        onClick={async () => {
                          await window.api.deleteMemory(m.id)
                          await load(query)
                        }}
                        className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10"
                      >
                        <IconTrash width={12} height={12} /> Sil
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="border-t border-zinc-200 px-5 py-3 dark:border-zinc-800">
          <textarea
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            rows={2}
            placeholder="Yeni bellek kaydı: örn. 'Kullanıcının adı Ahmet, yazılım geliştirici'"
            className="w-full resize-none rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm outline-none focus:border-indigo-400 dark:border-zinc-700 dark:bg-zinc-800"
          />
          <div className="mt-2 flex justify-end">
            <button
              onClick={async () => {
                if (!newContent.trim()) return
                try {
                  await window.api.addMemory(newContent.trim())
                  setNewContent('')
                  await load(query)
                  store().toast('success', 'Bellek kaydı eklendi.')
                } catch (err: any) {
                  store().toast('error', err?.message ?? 'Eklenemedi.')
                }
              }}
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-500"
            >
              Elle Ekle
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
