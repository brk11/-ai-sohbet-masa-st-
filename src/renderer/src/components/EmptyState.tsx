import { useApp } from '../store'
import { IconDatabase, IconMessage, IconPaperclip, IconSettings, IconTemplate } from './Icons'

export function EmptyState() {
  const apiKeySet = useApp((s) => s.settings?.apiKeySet ?? false)
  const store = useApp.getState

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-600/10 text-4xl text-indigo-500">
        <IconMessage width={30} height={30} />
      </div>
      <div>
        <h1 className="text-2xl font-bold">AI Sohbet</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Yerel masaüstü yapay zekâ asistanınız. Ctrl+N ile yeni bir sohbet başlatın.
        </p>
      </div>
      {!apiKeySet && (
        <button
          onClick={() => store().setSettingsOpen(true)}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          Başlamak için API anahtarı ekle
        </button>
      )}
      <div className="grid max-w-lg grid-cols-2 gap-3 text-left text-xs text-zinc-500">
        <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
          <IconPaperclip className="mb-1 text-indigo-400" />
          Dosya ekleyin: sürükle-bırak, Ekle butonu veya Ctrl+V ile resim ve dosya yapıştırın.
        </div>
        <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
          <IconTemplate className="mb-1 text-indigo-400" />
          Şablonlar: girdi kutusuna "/" yazın, kayıtlı prompt şablonları listelenir.
        </div>
        <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
          <IconDatabase className="mb-1 text-indigo-400" />
          Bellek: model kalıcı değeri olan bilgileri önerir, siz onaylarsınız. Ctrl+K ile her yerde arayın.
        </div>
        <div className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
          <IconSettings className="mb-1 text-indigo-400" />
          Kısayollar: Ctrl+N yeni sohbet, Ctrl+K arama, Ctrl+, ayarlar. Shift+Enter yeni satır.
        </div>
      </div>
    </div>
  )
}
