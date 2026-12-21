import { useEffect, type ReactNode } from 'react'

export interface MenuItem {
  label: string
  icon?: ReactNode
  onClick: () => void
  danger?: boolean
}

export function MenuPopover({
  items,
  onClose,
  className,
}: {
  items: Array<MenuItem | 'sep'>
  onClose: () => void
  className?: string
}) {
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.menu-popover')) onClose()
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', handler)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', handler)
      document.removeEventListener('keydown', esc)
    }
  }, [onClose])

  return (
    <div
      className={
        'menu-popover absolute z-40 min-w-[190px] rounded-lg border border-zinc-200 bg-white py-1 shadow-xl dark:border-zinc-700 dark:bg-zinc-900 ' +
        (className ?? '')
      }
    >
      {items.map((item, i) =>
        item === 'sep' ? (
          <div key={i} className="my-1 border-t border-zinc-200 dark:border-zinc-700" />
        ) : (
          <button
            key={i}
            onClick={() => {
              item.onClick()
              onClose()
            }}
            className={
              'flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 ' +
              (item.danger ? 'text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10' : 'text-zinc-700 dark:text-zinc-200')
            }
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ),
      )}
    </div>
  )
}
