import { useEffect, useRef } from 'react'
import { useApp } from '../store'
import { MessageItem } from './MessageItem'

export function MessageList() {
  const messages = useApp((s) => s.messages)
  const streaming = useApp((s) => s.streaming)
  const highlight = useApp((s) => s.highlightMessageId)
  const scroller = useRef<HTMLDivElement>(null)
  const lastMsg = messages[messages.length - 1]

  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 180
    if (nearBottom || lastMsg?.role === 'user') {
      el.scrollTop = el.scrollHeight
    }
  }, [messages, lastMsg?.role])

  useEffect(() => {
    if (!highlight) return
    const el = document.getElementById('msg-' + highlight)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      const t = setTimeout(() => useApp.getState().setHighlight(null), 2600)
      return () => clearTimeout(t)
    }
  }, [highlight])

  const lastAssistantId = [...messages].reverse().find((m) => m.role === 'assistant')?.id ?? null

  return (
    <div ref={scroller} className="flex-1 overflow-y-auto px-4 py-4">
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        {messages.map((m) => (
          <MessageItem
            key={m.id}
            message={m}
            isLastAssistant={m.id === lastAssistantId && m.role === 'assistant'}
            streaming={streaming && m.role === 'assistant' && m.id === messages[messages.length - 1]?.id}
          />
        ))}
      </div>
    </div>
  )
}
