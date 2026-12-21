import { useApp } from '../store'

export function ConfirmDialog() {
  const state = useApp((s) => s.confirmState)
  const close = useApp((s) => s.closeConfirm)
  if (!state) return null

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/40"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <div className="w-[420px] rounded-xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        <h3 className="mb-1.5 text-base font-semibold">{state.title}</h3>
        <p className="text-sm text-zinc-600 dark:text-zinc-300">{state.message}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            onClick={close}
            className="rounded-lg px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            Vazgeç
          </button>
          <button
            onClick={() => {
              state.onConfirm()
              close()
            }}
            className={
              'rounded-lg px-3 py-1.5 text-sm font-medium text-white ' +
              (state.danger ? 'bg-red-600 hover:bg-red-500' : 'bg-indigo-600 hover:bg-indigo-500')
            }
          >
            {state.confirmText ?? 'Tamam'}
          </button>
        </div>
      </div>
    </div>
  )
}
