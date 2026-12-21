import { useEffect, useRef, useState } from 'react'
import { useApp } from '../store'
import { highlightParts } from '../lib/util'
import type { SearchHit } from '../../../shared/types'
import { IconSearch, IconX } from './Icons'

export function SearchOverlay() {
  const open = useApp((s) => s.searchOpen)
  const close = useApp((s) => s.setSearchOpen)
  const openChat = useApp((s) => s.openChat)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [searching, setSearching] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setHits([])
      setTimeout(() => inputRef.current?.focus(), 30)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const q = query.trim()
    if (!q) {
      setHits([])
      return
    }
    setSearching(true)
    const t = setTimeout(async () => {
      try {
        setHits(await window.api.searchAll(q))
      } catch {
        setHits([])
      }
      setSearching(false)
    }, 300)
    return () => clearTimeout(t)
  }, [query, open])

  if (!open) return null

  const go = (h: SearchHit) => {
    close(false)
    void openChat(h.chatId, h.messageId || undefined)
  }

  return (
    <div
      className="fixed inset-0 z-[55] flex items-start justify-center bg-black/40 pt-16"
      onMouseDown={(e) => e.target === e.currentTarget && close(false)}
    >
      <div className="w-[620px] overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        <div className="relative border-b border-zinc-200 dark:border-zinc-800">
          <IconSearch
            width={16}
            height={16}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400"
          />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tüm sohbetlerde ara... (başlıklar ve mesaj içerikleri)"
            className="w-full bg-transparent py-4 pl-11 pr-10 text-base outline-none"
          />
          <button
            onClick={() => close(false)}
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <IconX />
          </button>
        </div>
        <div className="max-h-[420px] overflow-y-auto">
          {searching && <div className="px-4 py-3 text-sm text-zinc-400">Aranıyor...</div>}
          {!searching && query.trim() && hits.length === 0 && (
            <div className="px-4 py-3 text-sm text-zinc-400">Sonuç bulunamadı.</div>
          )}
          {hits.map((h, i) => (
            <button
              key={i}
              onClick={() => go(h)}
              className="flex w-full flex-col items-start border-b border-zinc-100 px-4 py-2.5 text-left hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/60"
            >
              <div className="flex w-full items-center gap-2">
                <span className="truncate text-xs font-semibold text-indigo-500">{h.chatTitle}</span>
                <span className="shrink-0 rounded-full bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-500 dark:bg-zinc-800">
                  {h.role === 'system' ? 'başlık' : h.role === 'user' ? 'kullanıcı' : 'asistan'}
                </span>
                <span className="ml-auto shrink-0 text-[10px] text-zinc-400">
                  {new Date(h.createdAt).toLocaleDateString('tr-TR')}
                </span>
              </div>
              <div className="mt-1 line-clamp-2 text-sm text-zinc-600 dark:text-zinc-300">
                {highlightParts(h.excerpt, query).map((p, j) =>
                  p.hit ? <mark key={j}>{p.text}</mark> : <span key={j}>{p.text}</span>,
                )}
              </div>
            </button>
          ))}
        </div>
        <div className="px-4 py-2 text-[11px] text-zinc-400">
          Sonuca tıklayınca sohbet açılır ve mesaj vurgulanır. · SQLite FTS5 ile tam metin arama
        </div>
      </div>
    </div>
  )
}
