export const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp']
export const TEXT_EXTENSIONS = [
  '.txt', '.md', '.markdown', '.csv', '.json', '.log', '.yml', '.yaml', '.xml',
  '.html', '.htm', '.css', '.scss', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx',
  '.py', '.pyw', '.java', '.kt', '.c', '.h', '.cpp', '.hpp', '.cs', '.go', '.rs',
  '.rb', '.php', '.swift', '.scala', '.sql', '.sh', '.bash', '.bat', '.ps1', '.psm1',
  '.ini', '.cfg', '.conf', '.toml', '.env', '.r', '.dart', '.vue', '.svelte', '.lua', '.pl',
]
export const DOC_EXTENSIONS = ['.pdf', '.docx']

export const FILE_INPUT_ACCEPT = [...IMAGE_EXTENSIONS, ...TEXT_EXTENSIONS, ...DOC_EXTENSIONS].join(',')

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024
export const MAX_FILE_BYTES = 25 * 1024 * 1024

export const CHUNK_SIZE = 4000
export const CHUNK_OVERLAP = 150
export const STORE_TEXT_CAP = 200_000

export const DEFAULT_TITLE = 'Yeni Sohbet'

export const DEFAULT_SETTINGS = {
  baseUrl: 'https://integrate.api.nvidia.com/v1',
  model: 'nvidia/nemotron-3-ultra-550b-a55b',
  temperature: 0.6,
  // Düşünen modeller (qwen vb.) yanıttan önce token harcar; 2048 sık sık yetmez.
  maxTokens: 8192,
  systemPrompt: 'Sen yardımcı ve dürüst bir Türkçe yapay zekâ asistanısın. Yanıtlarını Türkçe ver; gerekirse Markdown ve kod blokları kullan.',
  theme: 'dark',
  fontSize: 14,
  visionEnabled: false,
  memoryEnabled: true,
  toolsEnabled: true,
  minimizeToTray: true,
} as const
