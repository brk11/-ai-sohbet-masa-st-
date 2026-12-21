import { useEffect, useState } from 'react'
import { useApp } from '../store'
import { cn } from '../lib/util'
import { IconAlert, IconCheck, IconTrash, IconX } from './Icons'

const TABS = [
  { id: 'genel', label: 'Genel' },
  { id: 'api', label: 'API' },
  { id: 'bellek', label: 'Bellek' },
  { id: 'sablonlar', label: 'Şablonlar' },
  { id: 'kisayollar', label: 'Kısayollar' },
  { id: 'hakkinda', label: 'Hakkında' },
] as const

const CODE_MODELS = ['poolside/laguna-xs-2.1', 'bigcode/starcoder2-15b']

const COMMON_MODELS = [
  // Genel sohbet
  'moonshotai/kimi-k3.1-pro',
  'qwen/qwen4-35b-a3b',
  'nvidia/nemotron-3-ultra-550b-a55b',
  'nvidia/nemotron-3.5-super-vl-120b-a12b',
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  'z-ai/glm-5.3-flash',
  'minimaxai/minimax-m3.1-flash',
  'google/gemma-3-12b-it',
  'google/gemma-3-4b-it',
  'stepfun-ai/step-5-preview',
  'thinkingmachines/inkling-2-small',
  'thinkingmachines/inkling-2-mini',
  // Kod
  ...CODE_MODELS,
]

export function SettingsDialog() {
  const open = useApp((s) => s.settingsOpen)
  const settings = useApp((s) => s.settings)
  const close = useApp((s) => s.setSettingsOpen)
  const store = useApp.getState

  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('genel')
  const [local, setLocal] = useState<any>(null)
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [testing, setTesting] = useState(false)
  const [versions, setVersions] = useState<any>(null)

  // Şablonlar sekmesi için
  const [templates, setTemplates] = useState<any[]>([])
  const [newTplTitle, setNewTplTitle] = useState('')
  const [newTplContent, setNewTplContent] = useState('')
  const [editingTpl, setEditingTpl] = useState<string | null>(null)
  const [editingTplText, setEditingTplText] = useState('')

  useEffect(() => {
    if (open) {
      setLocal(settings ? { ...settings } : null)
      setTab('genel')
      setTestResult(null)
      setApiKeyInput('')
      void window.api.listTemplates().then(setTemplates)
      void window.api.getVersions().then(setVersions)
    }
  }, [open, settings])

  if (!open || !local) return null

  const set = (patch: any) => setLocal((l: any) => ({ ...l, ...patch }))

  const save = async () => {
    await store().saveSettings({
      baseUrl: local.baseUrl,
      model: local.model,
      temperature: Number(local.temperature),
      maxTokens: Number(local.maxTokens),
      systemPrompt: local.systemPrompt,
      theme: local.theme,
      fontSize: Number(local.fontSize),
      visionEnabled: !!local.visionEnabled,
      memoryEnabled: !!local.memoryEnabled,
      toolsEnabled: !!local.toolsEnabled,
      minimizeToTray: !!local.minimizeToTray,
    })
    store().toast('success', 'Ayarlar kaydedildi.')
  }

  const saveAndTest = async () => {
    await save()
    setTesting(true)
    setTestResult(null)
    try {
      const res = await window.api.testConnection()
      setTestResult(res)
    } catch (err: any) {
      setTestResult({ ok: false, message: err?.message ?? 'Test başarısız.' })
    }
    setTesting(false)
  }

  const inputCls =
    'w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm outline-none focus:border-indigo-400 dark:border-zinc-700 dark:bg-zinc-800'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onMouseDown={(e) => e.target === e.currentTarget && close(false)}
    >
      <div className="flex h-[600px] w-[760px] rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        {/* Sol: sekmeler */}
        <div className="w-44 shrink-0 border-r border-zinc-200 p-3 dark:border-zinc-800">
          <h2 className="mb-3 px-2 text-base font-bold">Ayarlar</h2>
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'mb-0.5 w-full rounded-lg px-3 py-2 text-left text-sm',
                tab === t.id
                  ? 'bg-indigo-50 font-medium text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300'
                  : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800',
              )}
            >
              {t.label}
            </button>
          ))}
          <div className="mt-4 flex justify-center px-2">
            <button
              onClick={() => close(false)}
              className="rounded-lg px-3 py-1.5 text-sm text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              Kapat (Esc)
            </button>
          </div>
        </div>

        {/* Sağ: içerik */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto p-5">
            {tab === 'genel' && (
              <div className="space-y-4">
                <h3 className="text-lg font-bold">Genel</h3>
                <div>
                  <label className="mb-1 block text-sm font-medium">Tema</label>
                  <div className="flex gap-2">
                    {(['dark', 'light'] as const).map((t) => (
                      <button
                        key={t}
                        onClick={() => set({ theme: t })}
                        className={cn(
                          'rounded-lg border px-4 py-1.5 text-sm',
                          local.theme === t
                            ? 'border-indigo-500 bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300'
                            : 'border-zinc-200 dark:border-zinc-700',
                        )}
                      >
                        {t === 'dark' ? 'Koyu' : 'Açık'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">
                    Yazı boyutu: {local.fontSize} px
                  </label>
                  <input
                    type="range"
                    min={12}
                    max={22}
                    value={local.fontSize}
                    onChange={(e) => set({ fontSize: Number(e.target.value) })}
                    className="w-64 accent-indigo-600"
                  />
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={!!local.minimizeToTray}
                    onChange={(e) => set({ minimizeToTray: e.target.checked })}
                    className="accent-indigo-600"
                  />
                  Kapatınca sistem tepsisine küçül (pencere arkada açık kalır, Ctrl+Shift+Space ile getirilir)
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={!!local.visionEnabled}
                    onChange={(e) => set({ visionEnabled: e.target.checked })}
                    className="accent-indigo-600"
                  />
                  Görsel destekli model kullanıyorum (resim eklerken uyarı gösterilmez)
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={!!local.toolsEnabled}
                    onChange={(e) => set({ toolsEnabled: e.target.checked })}
                    className="accent-indigo-600"
                  />
                  Araç sistemini etkinleştir (tarih/saat, hesap makinesi, dosya bölümü okuma)
                </label>
              </div>
            )}

            {tab === 'api' && (
              <div className="space-y-4">
                <h3 className="text-lg font-bold">API</h3>
                <div>
                  <label className="mb-1 block text-sm font-medium">API Anahtarı</label>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={apiKeyInput}
                      onChange={(e) => setApiKeyInput(e.target.value)}
                      placeholder={local.apiKeySet ? 'Anahtar kayıtlı — değiştirmek için yenisi girin' : 'nvapi-...'}
                      className={inputCls}
                    />
                    <button
                      onClick={async () => {
                        const ok = await store().setApiKey(apiKeyInput)
                        if (ok) setApiKeyInput('')
                      }}
                      className="shrink-0 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-500"
                    >
                      Kaydet
                    </button>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs text-zinc-500">
                    {local.apiKeySet ? (
                      <span className="flex items-center gap-1 text-emerald-500">
                        <IconCheck width={12} height={12} /> Anahtar kayıtlı
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-zinc-400">
                        <IconAlert width={12} height={12} /> Anahtar kayıtlı değil
                      </span>
                    )}
                    {!local.encryptionAvailable && (
                      <span className="text-amber-500">Sistem şifrelemesi kullanılamıyor!</span>
                    )}
                    {local.apiKeySet && (
                      <button
                        onClick={() => void store().clearApiKey()}
                        className="ml-auto text-red-500 hover:underline"
                      >
                        Anahtarı Sil
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">
                    Anahtar, Electron safeStorage ile işletim sistemi seviyesinde şifrelenir; düz metin
                    olarak saklanmaz. build.nvidia.com üzerinden ücretsiz anahtar alabilirsiniz.
                  </p>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">Base URL</label>
                  <input value={local.baseUrl} onChange={(e) => set({ baseUrl: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">Model</label>
                  <select
                    value={COMMON_MODELS.includes(local.model) ? local.model : '__custom__'}
                    onChange={(e) => {
                      if (e.target.value !== '__custom__') set({ model: e.target.value })
                    }}
                    className={inputCls}
                  >
                    {!COMMON_MODELS.includes(local.model) && (
                      <option value="__custom__">{local.model} (kayıtlı model)</option>
                    )}
                    <optgroup label="Genel sohbet">
                      {COMMON_MODELS.filter((m) => !CODE_MODELS.includes(m)).map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Kod">
                      {CODE_MODELS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="mb-1 block text-sm font-medium">
                      Temperature: {Number(local.temperature).toFixed(1)}
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.1}
                      value={local.temperature}
                      onChange={(e) => set({ temperature: Number(e.target.value) })}
                      className="w-full accent-indigo-600"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-medium">Maks. yanıt tokeni</label>
                    <input
                      type="number"
                      min={64}
                      max={32768}
                      value={local.maxTokens}
                      onChange={(e) => set({ maxTokens: Number(e.target.value) })}
                      className={inputCls}
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">Sistem Promptu</label>
                  <textarea
                    value={local.systemPrompt}
                    onChange={(e) => set({ systemPrompt: e.target.value })}
                    rows={4}
                    className={cn(inputCls, 'resize-y')}
                  />
                  <p className="mt-1 text-xs text-zinc-400">
                    Klasör bazlı ek prompt için kenar çubuğundaki klasör menüsünü kullanın.
                  </p>
                </div>
                <div>
                  <button
                    onClick={() => void saveAndTest()}
                    disabled={testing}
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {testing ? 'Test ediliyor...' : 'Kaydet ve Bağlantıyı Test Et'}
                  </button>
                  {testResult && (
                    <p className={cn('mt-2 text-sm', testResult.ok ? 'text-emerald-500' : 'text-red-500')}>
                      {testResult.message}
                    </p>
                  )}
                </div>
              </div>
            )}

            {tab === 'bellek' && (
              <div className="space-y-4">
                <h3 className="text-lg font-bold">Bellek</h3>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={!!local.memoryEnabled}
                    onChange={(e) => set({ memoryEnabled: e.target.checked })}
                    className="accent-indigo-600"
                  />
                  Uzun süreli bellek sistemini etkinleştir
                </label>
                <p className="text-sm text-zinc-500">
                  Etkinleştirildiğinde: ilgili bellek kayıtları her sohbete otomatik eklenir ve model
                  kalıcı değeri olan bilgileri ekleme önerisi olarak sunar (siz onaylarsınız).
                  Bellek kayıtlarını yönetmek için kenar çubuğundaki "Bellek" sayfasını kullanın.
                </p>
                <button
                  onClick={() => {
                    store().confirm({
                      title: 'Tüm Belleği Sil',
                      message:
                        'Tüm kalıcı bellek kayıtları (onaylılar ve bekleyenler) kalıcı olarak silinecek. Devam edilsin mi?',
                      confirmText: 'Tümünü Sil',
                      danger: true,
                      onConfirm: async () => {
                        await window.api.clearMemories()
                        store().toast('success', 'Tüm bellek kayıtları silindi.')
                      },
                    })
                  }}
                  className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-500"
                >
                  <IconTrash width={14} height={14} /> Tüm Belleği Sil
                </button>
              </div>
            )}

            {tab === 'sablonlar' && (
              <div className="space-y-3">
                <h3 className="text-lg font-bold">Prompt Şablonları</h3>
                <p className="text-sm text-zinc-500">
                  Sohbet girdisinde "/" yazarak şablonları hızlıca kullanabilirsiniz.
                </p>
                <div className="space-y-2">
                  {templates.map((t) => (
                    <div key={t.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-700">
                      {editingTpl === t.id ? (
                        <>
                          <input
                            value={t.title}
                            onChange={(e) =>
                              setTemplates((ts) => ts.map((x) => (x.id === t.id ? { ...x, title: e.target.value } : x)))
                            }
                            className="mb-2 w-full rounded-lg border border-indigo-400 bg-zinc-50 px-2 py-1.5 text-sm outline-none dark:bg-zinc-800"
                          />
                          <textarea
                            value={t.content}
                            onChange={(e) =>
                              setTemplates((ts) => ts.map((x) => (x.id === t.id ? { ...x, content: e.target.value } : x)))
                            }
                            rows={4}
                            className="w-full resize-y rounded-lg border border-indigo-400 bg-zinc-50 px-2 py-1.5 text-sm outline-none dark:bg-zinc-800"
                          />
                          <div className="mt-2 flex justify-end gap-2">
                            <button
                              onClick={() => setEditingTpl(null)}
                              className="rounded-lg px-2.5 py-1 text-sm text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                            >
                              Vazgeç
                            </button>
                            <button
                              onClick={async () => {
                                const cur = templates.find((x) => x.id === t.id)
                                await window.api.updateTemplate(t.id, { title: cur.title, content: cur.content })
                                await store().refreshTemplates()
                                setEditingTpl(null)
                                store().toast('success', 'Şablon güncellendi.')
                              }}
                              className="rounded-lg bg-indigo-600 px-2.5 py-1 text-sm text-white hover:bg-indigo-500"
                            >
                              Kaydet
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-medium">{t.title}</span>
                            <span className="flex gap-1">
                              <button
                                onClick={() => setEditingTpl(t.id)}
                                className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-indigo-500 dark:hover:bg-zinc-800"
                                title="Düzenle"
                              >
                                Düzenle
                              </button>
                              <button
                                onClick={async () => {
                                  await window.api.deleteTemplate(t.id)
                                  setTemplates((ts) => ts.filter((x) => x.id !== t.id))
                                  await store().refreshTemplates()
                                }}
                                className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-red-500 dark:hover:bg-zinc-800"
                                title="Sil"
                              >
                                <IconTrash width={14} height={14} />
                              </button>
                            </span>
                          </div>
                          <div className="mt-1 line-clamp-2 text-xs text-zinc-400">{t.content}</div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
                <div className="rounded-lg border border-dashed border-zinc-300 p-3 dark:border-zinc-700">
                  <input
                    value={newTplTitle}
                    onChange={(e) => setNewTplTitle(e.target.value)}
                    placeholder="Şablon başlığı"
                    className="mb-2 w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-sm outline-none focus:border-indigo-400 dark:border-zinc-700 dark:bg-zinc-800"
                  />
                  <textarea
                    value={newTplContent}
                    onChange={(e) => setNewTplContent(e.target.value)}
                    rows={3}
                    placeholder="Şablon içeriği (prompt metni)"
                    className="w-full resize-y rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-sm outline-none focus:border-indigo-400 dark:border-zinc-700 dark:bg-zinc-800"
                  />
                  <button
                    onClick={async () => {
                      if (!newTplTitle.trim() || !newTplContent.trim()) return
                      await window.api.addTemplate(newTplTitle.trim(), newTplContent.trim())
                      setTemplates(await window.api.listTemplates())
                      await store().refreshTemplates()
                      setNewTplTitle('')
                      setNewTplContent('')
                      store().toast('success', 'Şablon eklendi.')
                    }}
                    className="mt-2 rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-500"
                  >
                    Şablon Ekle
                  </button>
                </div>
              </div>
            )}

            {tab === 'kisayollar' && (
              <div className="space-y-2">
                <h3 className="text-lg font-bold">Kısayollar</h3>
                {[
                  ['Ctrl+N', 'Yeni sohbet'],
                  ['Ctrl+K', 'Tüm sohbetlerde arama (FTS5)'],
                  ['Ctrl+,', 'Ayarlar'],
                  ['Enter', 'Mesajı gönder'],
                  ['Shift+Enter', 'Yeni satır'],
                  ['Ctrl+Shift+Space', 'Pencereyi her yerden aç/gizle (global kısayol)'],
                  ['/', 'Şablon menüsünü aç (girdi kutusunda)'],
                  ['Ctrl+V', 'Resim veya dosya yapıştır'],
                ].map(([k, d]) => (
                  <div key={k} className="flex items-center justify-between rounded-lg bg-zinc-50 px-3 py-2 text-sm dark:bg-zinc-800">
                    <span className="rounded-md border border-zinc-300 bg-white px-2 py-0.5 font-mono text-xs dark:border-zinc-600 dark:bg-zinc-900">
                      {k}
                    </span>
                    <span className="text-zinc-500 dark:text-zinc-300">{d}</span>
                  </div>
                ))}
              </div>
            )}

            {tab === 'hakkinda' && (
              <div className="space-y-3">
                <h3 className="text-lg font-bold">Hakkında</h3>
                <p className="text-sm text-zinc-500">
                  AI Sohbet — Türkçe masaüstü yapay zekâ sohbet uygulaması.
                  Electron + React + TypeScript + SQLite.
                </p>
                {versions && (
                  <div className="space-y-1 rounded-lg bg-zinc-50 p-3 text-xs text-zinc-500 dark:bg-zinc-800">
                    <div>Uygulama sürümü: {versions.app}</div>
                    <div>Electron: {versions.electron}</div>
                    <div>Node: {versions.node}</div>
                    <div>Chromium: {versions.chrome}</div>
                  </div>
                )}
                <p className="text-xs text-zinc-400">
                  Veritabanı ve şifreli API anahtarı şu klasörde saklanır:
                  <br />
                  <span className="font-mono">%APPDATA%\AI Sohbet</span>
                </p>
              </div>
            )}
          </div>

          {/* Alt kaydet çubuğu */}
          <div className="flex items-center justify-between border-t border-zinc-200 px-5 py-3 dark:border-zinc-800">
            <button
              onClick={() => close(false)}
              className="flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
            >
              <IconX width={14} height={14} /> Kapat
            </button>
            <button
              onClick={() => void save()}
              className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-500"
            >
              Ayarları Kaydet
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
