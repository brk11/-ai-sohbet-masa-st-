import { useApp } from '../store'
import { cn } from '../lib/util'
import { IconAlert, IconCheck, IconX } from './Icons'

export function Toasts() {
  const toasts = useApp((s) => s.toasts)
  const proposals = useApp((s) => s.proposals)
  const dismiss = useApp((s) => s.dismissToast)
  const approve = useApp((s) => s.approveProposal)
  const reject = useApp((s) => s.rejectProposal)

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-[340px] flex-col gap-2">
      {proposals.map((p) => (
        <div
          key={p.id}
          className="pointer-events-auto rounded-xl border border-indigo-400/50 bg-white p-3 shadow-2xl dark:bg-zinc-900"
        >
          <div className="mb-1 text-xs font-semibold text-indigo-500">
            Bellek Önerisi
          </div>
          <div className="text-sm text-zinc-700 dark:text-zinc-200">{p.content}</div>
          <div className="mt-2 flex justify-end gap-2">
            <button
              onClick={() => void reject(p.id)}
              className="rounded-lg px-2.5 py-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              Reddet
            </button>
            <button
              onClick={() => void approve(p.id)}
              className="rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500"
            >
              Onayla
            </button>
          </div>
        </div>
      ))}
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            'pointer-events-auto flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm shadow-xl',
            t.kind === 'error'
              ? 'border-red-500/50 bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300'
              : t.kind === 'success'
                ? 'border-emerald-500/50 bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                : 'border-zinc-200 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200',
          )}
        >
          {t.kind === 'error' ? (
            <IconAlert width={15} height={15} className="mt-0.5 shrink-0" />
          ) : t.kind === 'success' ? (
            <IconCheck width={15} height={15} className="mt-0.5 shrink-0" />
          ) : null}
          <span className="flex-1">{t.text}</span>
          <button onClick={() => dismiss(t.id)} className="shrink-0 opacity-60 hover:opacity-100">
            <IconX width={14} height={14} />
          </button>
        </div>
      ))}
    </div>
  )
}
