import { useApp } from '../store'
import { fmtBytes } from '../lib/util'
import type { Attachment } from '../../../shared/types'
import { IconCheck, IconFileText, IconImage, IconTrash, IconX } from './Icons'

function IconFor({ att }: { att: Attachment }) {
  if (att.kind === 'image' && att.dataUrl) {
    return <img src={att.dataUrl} alt={att.name} className="h-9 w-9 shrink-0 rounded-md object-cover" />
  }
  if (att.kind === 'image') return <IconImage width={16} height={16} className="shrink-0 text-emerald-500" />
  return <IconFileText width={16} height={16} className="shrink-0 text-sky-500" />
}

export function AttachmentChip({
  att,
  onRemove,
}: {
  att: Attachment
  onRemove?: () => void
}) {
  return (
    <div className="flex max-w-[260px] items-center gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs shadow-sm dark:border-zinc-700 dark:bg-zinc-800">
      <IconFor att={att} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium" title={att.name}>
          {att.name}
        </div>
        <div className="text-[10px] text-zinc-400">
          {att.extracting ? 'işleniyor...' : fmtBytes(att.size)}
          {att.chunkCount && att.chunkCount > 1 ? ` · ${att.chunkCount} bölüm` : ''}
          {att.truncated ? ' · kısaltıldı' : ''}
        </div>
      </div>
      {att.extracting ? (
        <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent" />
      ) : (
        !att.extracting && !onRemove && <IconCheck width={14} height={14} className="shrink-0 text-emerald-500" />
      )}
      {onRemove && (
        <button
          onClick={onRemove}
          className="shrink-0 rounded p-0.5 text-zinc-400 hover:text-red-500"
          title="Kaldır"
        >
          <IconX width={13} height={13} />
        </button>
      )}
    </div>
  )
}

export function PendingAttachments() {
  const pending = useApp((s) => s.pendingAttachments)
  const remove = useApp((s) => s.removePendingAttachment)
  if (pending.length === 0) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {pending.map((a) => (
        <AttachmentChip key={a.id} att={a} onRemove={() => remove(a.id)} />
      ))}
    </div>
  )
}

export { IconTrash as _IconTrash }
