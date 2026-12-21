// Kullanim: node scripts/list-models.mjs nvapi-ANAHTARIN
// veya: npm run models -- nvapi-ANAHTARIN
const key = process.argv[2]?.trim()
const baseUrl = process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1'

if (!key) {
  console.log('Not: Anahtar verilmedi. NVIDIA model listesi anahtarsiz da goruntulenebilir.\n')
}

const res = await fetch(`${baseUrl}/models`, {
  headers: key ? { Authorization: `Bearer ${key}` } : {},
})
if (!res.ok) {
  const text = await res.text().catch(() => '')
  console.error(`Hata ${res.status}: ${text || res.statusText}`)
  process.exit(1)
}

const body = await res.json()
const ids = (body.data || [body]).map((m) => m.id).filter(Boolean).sort()
console.log(`Bu anahtarla erisilebilen model sayisi: ${ids.length}`)
for (const id of ids) console.log(id)
