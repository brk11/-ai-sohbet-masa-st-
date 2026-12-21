// Oturum kayıtları (~/.ai-sohbet-cli/sessions/<id>.json)
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { SESSIONS_DIR } from './config.mjs'

function makeId() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  return `${stamp}-${crypto.randomBytes(2).toString('hex')}`
}

export function newSession({ cwd, model }) {
  const now = new Date().toISOString()
  return {
    id: makeId(),
    title: 'Yeni oturum',
    cwd,
    model,
    createdAt: now,
    updatedAt: now,
    messages: [],
    todos: [],
    usage: { promptTokens: 0, completionTokens: 0 },
  }
}

function validId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]+$/.test(id)
}

function sessionFile(id) {
  return path.join(SESSIONS_DIR, `${id}.json`)
}

export function saveSessionFile(session) {
  if (!session || !validId(session.id)) return
  try {
    fs.mkdirSync(SESSIONS_DIR, { recursive: true })
    session.updatedAt = new Date().toISOString()
    fs.writeFileSync(sessionFile(session.id), JSON.stringify(session, null, 2), 'utf8')
  } catch {
    // kayıt hatası oturumu kesmez
  }
}

export function listSessions() {
  let files = []
  try {
    files = fs.readdirSync(SESSIONS_DIR).filter((f) => f.endsWith('.json'))
  } catch {
    return []
  }
  const out = []
  for (const f of files) {
    try {
      const s = JSON.parse(fs.readFileSync(path.join(SESSIONS_DIR, f), 'utf8'))
      if (!s || typeof s !== 'object' || !validId(s.id)) continue
      if (!Array.isArray(s.messages)) s.messages = []
      if (!Array.isArray(s.todos)) s.todos = []
      if (!s.usage || typeof s.usage !== 'object') s.usage = { promptTokens: 0, completionTokens: 0 }
      if (!s.title) s.title = 'Yeni oturum'
      out.push(s)
    } catch {
      // bozuk dosyayı yoksay
    }
  }
  out.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
  return out
}

export function findSession(ref) {
  const q = String(ref || '').trim().toLowerCase()
  if (!q) return null
  const all = listSessions()
  return all.find((s) => s.id.toLowerCase() === q) || all.find((s) => s.id.toLowerCase().startsWith(q)) || null
}

export function deleteSessionFile(id) {
  if (!validId(id)) return false
  try {
    fs.unlinkSync(sessionFile(id))
    return true
  } catch {
    return false
  }
}
