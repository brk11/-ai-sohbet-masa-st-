import { useState } from 'react'
import { useApp } from '../store'
import type { Attachment, Message } from '../../../shared/types'
import { cn, estTokens, timeShort } from '../lib/util'
import { Markdown } from './Markdown'
import { AttachmentChip } from './AttachmentChips'
import { IconAlert, IconCheck, IconCopy, IconEdit, IconRefresh, IconTrash } from './Icons'

function ToolChips({ tools }: { tools: NonNullable<Message['toolCalls']> }) {
  if (tools.length === 0) return null
  return (
    <div className="mt-1 flex flex-wrap gap-1.5">
      {tools.map((t, i) => (
        <details key={i} className="rounded-full border border-zinc-300 text-xs dark:border-zinc-700">
          <summary className="cursor-pointer select-none px-2.5 py-0.5 text-zinc-500 dark:text-zinc-400">
            Araç: {t.name} {t.ok ? '' : '(hata)'}
          </summary>
          <div className="mx-2 mb-2 rounded-md bg-zinc-100 p-2 dark:bg-zinc-800">
            <div className="mb-1 whitespace-pre-wrap break-all text-[11px] text-zinc-500">
              argümanlar: {t.args}
            </div>
            <div className="whitespace-pre-wrap text-[11px] text-zinc-600 dark:text-zinc-300">
              {t.result}
            </div>
          </div>
        </details>
      ))}
    </div>
  )
}

export function MessageItem({
  message,
  isLastAssistant,
  streaming,
}: {
  message: Message
  isLastAssistant: boolean
  streaming: boolean
}) {
  const store = useApp.getState
  const [editing, setEditing] = useState(false)
  const [editText, setEditText] = useState('')
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content)
      setCopied(true)
      store().toast('success', 'Mesaj kopyalandı.')
      setTimeout(() => setCopied(false), 1500)
    } catch {
      store().toast('error', 'Kopyalama başarısız.')
    }
  }

  const isUser = message.role === 'user'
  const showPendingDots = streaming && message.content.length === 0

  return (
    <div
      id={'msg-' + message.id}
      className={cn(
        'group flex flex-col rounded-xl transition-shadow',
        isUser ? 'items-end' : 'items-start',
        highlightEffect(message.id),
      )}
    >
      {/* Ek dosya kartları */}
      {message.attachments && message.attachments.length > 0 && (
        <div className={cn('mb-1 flex flex-wrap gap-1.5', isUser && 'justify-end')}>
          {message.attachments.map((a) => (
            <AttachmentChip key={a.id} att={a} />
          ))}
        </div>
      )}

      {isUser ? (
        <div className="max-w-[80%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-indigo-600 px-4 py-2.5 text-white" style={{ fontSize: 'var(--chat-fs, 14px)' }}>
          {message.content}
        </div>
      ) : (
        <div className="max-w-full rounded-2xl rounded-bl-md border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900" style={{ fontSize: 'var(--chat-fs, 14px)' }}>
          {message.reasoning && message.reasoning.trim().length > 0 && (
            <details
              className="mb-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-400"
              open={streaming && message.content.length === 0}
            >
              <summary className="cursor-pointer select-none">
                {streaming && message.content.length === 0 ? 'Düşünüyor...' : 'Düşünme süreci'}
              </summary>
              <div className="mt-1.5 max-h-56 overflow-y-auto whitespace-pre-wrap break-words">
                {message.reasoning}
              </div>
            </details>
          )}
          {showPendingDots ? (
            <div className="flex items-center gap-1 py-1" aria-label="yanıt bekleniyor">
              <span className="h-2 w-2 animate-bounce rounded-full bg-indigo-400 [animation-delay:0ms]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-indigo-400 [animation-delay:150ms]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-indigo-400 [animation-delay:300ms]" />
            </div>
          ) : (
            <div className={streaming ? 'streaming-caret' : ''}>
              <Markdown text={message.content} />
            </div>
          )}
          <ToolChips tools={message.toolCalls ?? []} />
          {message.error && (
            <div className="mt-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-500">
              <div className="flex items-start gap-2">
                <IconAlert width={15} height={15} className="mt-0.5 shrink-0" />
                <span>{message.error}</span>
              </div>
              <button
                onClick={() => void store().regenerate()}
                className="mt-1.5 flex items-center gap-1 rounded-md bg-red-500/15 px-2 py-1 text-xs font-medium hover:bg-red-500/25"
              >
                <IconRefresh width={12} height={12} /> Yeniden Dene
              </button>
            </div>
          )}
        </div>
      )}

      {/* Düzenleme alanı */}
      {editing && (
        <div className="mt-1 w-full max-w-[80%]">
          <textarea
            autoFocus
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            rows={Math.min(10, Math.max(2, editText.split('\n').length + 1))}
            className="w-full resize-none rounded-lg border border-indigo-400 bg-white px-3 py-2 outline-none dark:bg-zinc-900"
          />
          <div className="mt-1 text-right text-[11px] text-zinc-400">
            Not: bu mesajdan sonraki tüm mesajlar silinecek ve yanıt yeniden üretilecek.
          </div>
          <div className="mt-1 flex justify-end gap-2">
            <button
              onClick={() => setEditing(false)}
              className="rounded-lg px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Vazgeç
            </button>
            <button
              onClick={() => {
                setEditing(false)
                if (editText.trim()) void store().editResend(message.id, editText.trim())
              }}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-500"
            >
              Kaydet ve Gönder
            </button>
          </div>
        </div>
      )}

      {/* Aksiyon butonları */}
      {!editing && (
        <div className="mt-1 flex items-center gap-1 text-[11px] text-zinc-400 opacity-0 transition-opacity group-hover:opacity-100">
          <span>{timeShort(message.createdAt)}</span>
          {!isUser && message.content.length > 0 && (
            <span className="ml-1">~{estTokens(message.content)} token</span>
          )}
          <button onClick={copy} className="ml-1 rounded p-1 hover:bg-zinc-200 dark:hover:bg-zinc-800" title="Kopyala">
            {copied ? <IconCheck width={13} height={13} /> : <IconCopy width={13} height={13} />}
          </button>
          {isUser && !streaming && (
            <button
              onClick={() => {
                setEditText(message.content)
                setEditing(true)
              }}
              className="rounded p-1 hover:bg-zinc-200 dark:hover:bg-zinc-800"
              title="Düzenle ve tekrar gönder"
            >
              <IconEdit width={13} height={13} />
            </button>
          )}
          {isLastAssistant && !streaming && (
            <button
              onClick={() => void store().regenerate()}
              className="rounded p-1 hover:bg-zinc-200 dark:hover:bg-zinc-800"
              title="Yeniden oluştur"
            >
              <IconRefresh width={13} height={13} />
            </button>
          )}
          {!streaming && (
            <button
              onClick={() => void store().deleteMessage(message.id)}
              className="rounded p-1 hover:bg-zinc-200 hover:text-red-500 dark:hover:bg-zinc-800"
              title="Mesajı sil"
            >
              <IconTrash width={13} height={13} />
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function highlightEffect(id: string): string {
  const hl = useApp.getState().highlightMessageId
  return hl === id ? 'msg-highlight' : ''
}

export type { Attachment }
