import { useEffect, useRef, useState } from 'react'
import { useApp } from '../store'
import { estTokens } from '../lib/util'
import { FILE_INPUT_ACCEPT } from '../../../shared/constants'
import { PendingAttachments } from './AttachmentChips'
import { IconPaperclip, IconSend, IconStop, IconTemplate } from './Icons'

export function Composer() {
  const [text, setText] = useState('')
  const [tplMenu, setTplMenu] = useState(false)
  const streaming = useApp((s) => s.streaming)
  const templates = useApp((s) => s.templates)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const store = useApp.getState

  // Global yapıştırma desteği (pencere herhangi bir yerinde Ctrl+V)
  useEffect(() => {
    const handler = (e: ClipboardEvent) => {
      const s = useApp.getState()
      if (s.searchOpen || s.settingsOpen || s.memoryOpen || s.confirmState) return
      const files = Array.from(e.clipboardData?.files ?? [])
      if (files.length > 0) {
        e.preventDefault()
        void s.addFiles(files)
        return
      }
      // Metin yapıştırması: odak bir metin alanındaysa varsayılan davranış sürsün
      const el = document.activeElement
      const inTextField = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')
      if (!inTextField) {
        const txt = e.clipboardData?.getData('text/plain')
        if (txt && s.currentChatId) {
          e.preventDefault()
          setText((t) => t + txt)
        }
      }
    }
    window.addEventListener('paste', handler)
    return () => window.removeEventListener('paste', handler)
  }, [])

  // "/" ile şablon menüsü
  const tplQuery = /^\/([\p{L}\w-]*)$/u.exec(text.trimEnd())
  const tplResults = tplQuery
    ? templates.filter((t) =>
        t.title.toLocaleLowerCase('tr').includes(tplQuery[1].toLocaleLowerCase('tr')),
      )
    : []

  const autoGrow = () => {
    const ta = taRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = Math.min(220, ta.scrollHeight) + 'px'
  }

  const doSend = () => {
    const s = useApp.getState()
    if (s.streaming) return
    const atts = s.pendingAttachments
    if (!text.trim() && atts.length === 0) return
    void s.send(text, atts)
    setText('')
    setTplMenu(false)
    const ta = taRef.current
    if (ta) ta.style.height = 'auto'
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (tplMenu && tplResults.length > 0) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        setText(tplResults[0].content)
        setTplMenu(false)
        return
      }
      if (e.key === 'Escape') {
        setTplMenu(false)
        return
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && !(e.nativeEvent as any).isComposing) {
      e.preventDefault()
      doSend()
    }
  }

  const pickFiles = () => fileRef.current?.click()

  return (
    <div className="border-t border-zinc-200 px-4 py-3 dark:border-zinc-800">
      <div className="mx-auto max-w-3xl">
        <PendingAttachments />

        {tplMenu && tplQuery && (
          <div className="mb-1.5 max-h-56 overflow-y-auto rounded-lg border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
            {tplResults.length === 0 ? (
              <div className="px-3 py-2 text-xs text-zinc-400">
                {templates.length === 0
                  ? 'Şablon yok. Ayarlar > Şablonlar bölümünden ekleyebilirsiniz.'
                  : 'Eşleşen şablon yok.'}
              </div>
            ) : (
              tplResults.map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    setText(t.content)
                    setTplMenu(false)
                    taRef.current?.focus()
                  }}
                  className="flex w-full flex-col items-start px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <span className="text-sm font-medium">{t.title}</span>
                  <span className="line-clamp-1 text-[11px] text-zinc-400">{t.content}</span>
                </button>
              ))
            )}
          </div>
        )}

        <div className="relative rounded-2xl border border-zinc-300 bg-white focus-within:border-indigo-400 dark:border-zinc-700 dark:bg-zinc-900">
          <textarea
            ref={taRef}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              autoGrow()
              const t = e.target.value.trimEnd()
              if (/^\/[\p{L}\w-]*$/u.test(t)) setTplMenu(true)
              else setTplMenu(false)
            }}
            onKeyDown={onKeyDown}
            placeholder="Mesajınızı yazın... (Enter: gönder, Shift+Enter: yeni satır, /: şablonlar)"
            rows={1}
            className="max-h-[220px] w-full resize-none bg-transparent px-4 pb-1 pt-3 outline-none"
            style={{ fontSize: 'var(--chat-fs, 14px)' }}
          />
          <div className="flex items-center gap-1 px-2.5 pb-2 pt-0.5">
            <button
              onClick={pickFiles}
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800"
              title="Dosya ekle"
            >
              <IconPaperclip />
            </button>
            <button
              onClick={() => setTplMenu((v) => !v)}
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800"
              title="Şablonlar (/)"
            >
              <IconTemplate />
            </button>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept={FILE_INPUT_ACCEPT}
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? [])
                if (files.length) void useApp.getState().addFiles(files)
                e.target.value = ''
              }}
            />
            <span className="flex-1" />
            {text.length > 0 && (
              <span className="mr-2 text-[11px] text-zinc-400">
                {text.length} karakter · ~{estTokens(text)} token
              </span>
            )}
            {streaming ? (
              <button
                onClick={() => void useApp.getState().stop()}
                className="flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-red-500"
                title="Yanıtı durdur"
              >
                <IconStop width={14} height={14} /> Durdur
              </button>
            ) : (
              <button
                onClick={doSend}
                disabled={!text.trim() && useApp.getState().pendingAttachments.length === 0}
                className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
                title="Gönder (Enter)"
              >
                <IconSend width={14} height={14} /> Gönder
              </button>
            )}
          </div>
        </div>
        <p className="mt-1.5 text-center text-[10px] text-zinc-400">
          Dosyaları pencereye sürükleyip bırakabilir, Ctrl+V ile resim/dosya yapıştırabilirsiniz.
        </p>
      </div>
    </div>
  )
}
