// Yapılandırma ve yollar
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const CLI_DIR = path.resolve(__dirname, '..')
export const APP_DIR = path.join(os.homedir(), '.ai-sohbet-cli')
export const CONFIG_FILE = path.join(APP_DIR, 'config.json')
export const SESSIONS_DIR = path.join(APP_DIR, 'sessions')
export const LEGACY_KEY_FILE = path.join(CLI_DIR, '.key')

export const DEFAULT_BASE_URL = 'https://integrate.api.nvidia.com/v1'
export const DEFAULT_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b'

// AI Sohbet uygulamasındaki model listesiyle aynı
export const POPULAR_MODELS = [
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
  'poolside/laguna-xs-2.1',
  'bigcode/starcoder2-15b',
]

export const DEFAULTS = Object.freeze({
  apiKey: '',
  model: DEFAULT_MODEL,
  baseUrl: DEFAULT_BASE_URL,
  temperature: 0.6,
  maxTokens: 8192,
  thinking: false,
  showReasoning: true,
  autoApprove: false,
  maxRounds: 30,
  memories: [],
})

function clampNumber(value, min, max, fallback) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

function readJson(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function loadConfig() {
  const raw = readJson(CONFIG_FILE) ?? {}
  const cfg = { ...DEFAULTS }
  for (const key of Object.keys(DEFAULTS)) {
    if (raw[key] !== undefined && raw[key] !== null) cfg[key] = raw[key]
  }
  cfg.model = String(cfg.model || DEFAULT_MODEL).trim() || DEFAULT_MODEL
  cfg.baseUrl = String(cfg.baseUrl || DEFAULT_BASE_URL).trim().replace(/\/+$/, '') || DEFAULT_BASE_URL
  cfg.apiKey = String(cfg.apiKey || '').trim()
  cfg.temperature = clampNumber(cfg.temperature, 0, 2, DEFAULTS.temperature)
  cfg.maxTokens = Math.round(clampNumber(cfg.maxTokens, 256, 65536, DEFAULTS.maxTokens))
  cfg.maxRounds = Math.round(clampNumber(cfg.maxRounds, 1, 100, DEFAULTS.maxRounds))
  cfg.thinking = Boolean(cfg.thinking)
  cfg.showReasoning = cfg.showReasoning !== false
  cfg.autoApprove = Boolean(cfg.autoApprove)
  cfg.memories = Array.isArray(cfg.memories)
    ? cfg.memories.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()).slice(0, 50)
    : []
  return cfg
}

export function saveConfig(patch) {
  const current = readJson(CONFIG_FILE) ?? {}
  const next = { ...current, ...patch }
  fs.mkdirSync(APP_DIR, { recursive: true })
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 })
  return next
}

export function readLegacyKey() {
  try {
    return fs.readFileSync(LEGACY_KEY_FILE, 'utf8').trim()
  } catch {
    return ''
  }
}

export function maskKey(key) {
  const k = String(key || '').trim()
  if (!k) return '(yok)'
  if (k.length <= 10) return '••••••'
  return `${k.slice(0, 6)}…${k.slice(-4)}`
}
