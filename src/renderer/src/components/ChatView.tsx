import { useApp } from '../store'
import { ChatHeader } from './ChatHeader'
import { MessageList } from './MessageList'
import { Composer } from './Composer'

export function ChatView() {
  const currentChatId = useApp((s) => s.currentChatId)
  if (!currentChatId) return null
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <ChatHeader />
      <MessageList />
      <Composer />
    </div>
  )
}
