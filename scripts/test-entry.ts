import assert from 'node:assert'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { Store } from '../src/main/db/store'
import { openDatabase } from '../src/main/db/database'
import { ToolRegistry } from '../src/main/tools/registry'
import { OpenAICompatProvider } from '../src/main/providers/openai-compat'
import {
  buildApiMessages,
  buildSystemPrompt,
  extractAttachmentChunks,
  selectMemories,
} from '../src/main/services/contextBuilder'
import { splitChunks, FileExtractService } from '../src/main/services/fileExtract'
import { stripThinkBlocks } from '../src/main/lib/text'
import type { AppSettings } from '../src/main/../shared/types'

let passed = 0
function ok(name: string): void {
  passed++
  console.log('  PASS ' + name)
}

async function main(): Promise<void> {
  // ---------- Veritabanı ----------
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aichat-db-'))
  const store = new Store(openDatabase(path.join(dir, 't.db')))

  const folder = store.folders.create('İş')
  const chat = store.chats.create(folder.id)
  store.chats.rename(chat.id, 'Test Sohbeti')
  const m1 = store.messages.insert({
    chatId: chat.id,
    role: 'user',
    content: 'Merhaba dünya, bu bir deneme mesajıdır',
  })
  const m2 = store.messages.insert({
    chatId: chat.id,
    role: 'assistant',
    content: 'Size nasıl yardımcı olabilirim?',
  })
  assert.strictEqual(store.chats.get(chat.id)!.title, 'Test Sohbeti')
  assert.strictEqual(store.chats.get(chat.id)!.pinned, false)

  const hits = store.search.all('deneme')
  assert.ok(hits.some((h) => h.messageId === m1.id), 'FTS ilk mesajı bulmalı')
  ok('FTS arama')

  store.messages.updateContent(m2.id, 'Güncellenmiş yanıt')
  assert.ok(store.search.all('Güncellenmiş').some((h) => h.messageId === m2.id))
  ok('FTS güncelleme senkronu')

  store.chats.pin(chat.id, true)
  assert.ok(store.chats.list()[0].pinned)
  assert.ok(store.search.all('Test').some((h) => h.chatId === chat.id && h.messageId === ''))
  ok('başlık arama + sabitleme')

  // ---------- Bellek ----------
  const mem = store.memories.add('Kullanıcının adı Ahmet', null, 'approved')
  store.memories.add('Bekleyen bir öneri var', null, 'pending')
  assert.strictEqual(store.memories.listApproved().length, 1)
  assert.strictEqual(store.memories.list().length, 2)
  const approved = store.memories.setStatus(store.memories.list()[1].id, 'approved')
  assert.strictEqual(approved.status, 'approved')
  ok('bellek ekleme/filtreleme/onaylama')

  // ---------- Klasörler ----------
  store.folders.update(folder.id, { systemPrompt: 'Kısa yanıt ver.' })
  assert.strictEqual(store.folders.get(folder.id)!.systemPrompt, 'Kısa yanıt ver.')
  const chatInFolder = store.chats.create(folder.id)
  store.folders.delete(folder.id)
  assert.strictEqual(store.chats.get(chatInFolder.id)!.folderId, null)
  ok('klasör silinince sohbetler ana listeye taşınır')

  // ---------- Araçlar ----------
  const reg = new ToolRegistry(process.env.TOOLS_DIR!)
  assert.ok(reg.list().length >= 3, 'araç sayısı: ' + reg.list().length)
  const calc = reg.get('hesap_makinesi')!
  const calcOut = String(await calc.execute({ expression: '2+2*3' }, { chatId: 'x', getFileChunks: () => [] }))
  assert.ok(calcOut.includes('8'), calcOut)
  const badCalc = String(
    await calc.execute({ expression: 'process.exit(1)' }, { chatId: 'x', getFileChunks: () => [] }),
  )
  assert.ok(badCalc.startsWith('Hesaplanamadı'), badCalc)
  const dt = reg.get('tarih_saat')!
  const dtOut = String(await dt.execute({}, { chatId: 'x', getFileChunks: () => [] }))
  assert.ok(/\d{4}/.test(dtOut))
  ok('araçlar (hesap makinesi güvenli, tarih/saat)')

  // ---------- Dosya bölümü aracı ----------
  const bigText = Array.from({ length: 3000 }, (_, i) => `satir ${i} kelime icerik`).join('\n')
  assert.ok(splitChunks(bigText).length > 10)
  const att = {
    id: 'a1',
    name: 'buyuk.txt',
    mime: 'text/plain',
    kind: 'text' as const,
    size: bigText.length,
    text: bigText,
    chunkCount: splitChunks(bigText).length,
  }
  const chunks = extractAttachmentChunks([att])
  assert.ok(chunks[0].chunks.length > 10)
  const fc = reg.get('dosya_bolumu_oku')!
  const fcOut = String(
    await fc.execute({ dosyaAdi: 'buyuk.txt', bolum: 2 }, { chatId: 'x', getFileChunks: () => chunks }),
  )
  assert.ok(fcOut.includes('Bölüm 2'), fcOut.slice(0, 60))
  ok('dosya bölümü aracı + parçalama')

  // ---------- Bağlam oluşturucu ----------
  const settings: AppSettings = {
    baseUrl: 'https://x/v1',
    model: 'm',
    temperature: 0.6,
    maxTokens: 2048,
    systemPrompt: 'Sen yardımcı bir asistansın.',
    theme: 'dark',
    fontSize: 14,
    visionEnabled: false,
    memoryEnabled: true,
    toolsEnabled: true,
    minimizeToTray: true,
  }
  const sys = buildSystemPrompt(settings, store.folders.list()[0] ?? null, store.memories.listApproved())
  assert.ok(sys.includes('Kalıcı Bellek'))
  const msgs = buildApiMessages(sys, [
    {
      id: '1',
      chatId: 'c',
      role: 'user',
      content: 'selam',
      attachments: [
        { id: 'a1', name: 'buyuk.txt', mime: 'text/plain', kind: 'text', size: 30000, text: 'x'.repeat(30000) },
      ],
      toolCalls: null,
      error: null,
      createdAt: '',
    },
  ], false)
  assert.strictEqual(msgs[0].role, 'system')
  assert.ok(String(msgs[1].content).includes('Ek dosya'))
  assert.ok(String(msgs[1].content).includes('dosya_bolumu_oku'))
  ok('bağlam oluşturucu (sistem prompt + ek dosya bütçesi)')

  const picked = selectMemories(store.memories.listApproved(), 'Ahmet ile proje konuşuyoruz')
  assert.ok(picked.some((m) => m.id === mem.id))
  ok('bellek seçim puanlaması')

  // ---------- Dosya çıkarma ----------
  const fx = new FileExtractService()
  const txtPath = path.join(dir, 'not.txt')
  fs.writeFileSync(txtPath, 'Bu bir deneme icerigidir', 'utf-8')
  const ext = await fx.extractPath(txtPath)
  assert.strictEqual(ext.kind, 'text')
  assert.ok(ext.text!.includes('deneme'))
  const jsonPath = path.join(dir, 'veri.json')
  fs.writeFileSync(jsonPath, JSON.stringify({ a: 1 }), 'utf-8')
  const ext2 = await fx.extractPath(jsonPath)
  assert.strictEqual(ext2.mime, 'application/json')
  const binPath = path.join(dir, 'yok.xyz')
  fs.writeFileSync(binPath, Buffer.from([0, 1, 2, 3]), 'binary')
  await assert.rejects(() => fx.extractPath(binPath), /Desteklenmeyen/)
  await assert.rejects(() => fx.extractPath(path.join(dir, 'gercekten-yok.xyz')), /bulunamadı/)
  ok('metin dosyası çıkarma + desteklenmeyen tür hatası')

  // ---------- Provider (sahte SSE sunucusu) ----------
  const provider = new OpenAICompatProvider()
  let call = 0
  const server = http.createServer((req, res) => {
    let data = ''
    req.on('data', (c) => (data += c))
    req.on('end', () => {
      call++
      if (req.url?.includes('/models')) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ data: [{ id: 'm1' }, { id: 'm2' }] }))
        return
      }
      if (call === 1) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' })
        const chunks = [
          { choices: [{ delta: { content: 'Merhaba' } }] },
          { choices: [{ delta: { content: ' dostum' } }] },
          {
            choices: [
              {
                delta: {
                  tool_calls: [
                    { index: 0, id: 'call1', function: { name: 'hesap_makinesi', arguments: '{"expression": "2+2"}' } },
                  ],
                },
              },
            ],
          },
          { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
        ]
        for (const c of chunks) res.write(`data: ${JSON.stringify(c)}\n\n`)
        res.write('data: [DONE]\n\n')
        res.end()
      } else if (call === 2) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' })
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Sonuç: 4' } }] })}\n\n`)
        res.write(
          `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 2 } })}\n\n`,
        )
        res.write('data: [DONE]\n\n')
        res.end()
      } else {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({ choices: [{ message: { role: 'assistant', content: '<think>düşünelim</think>Kısa Başlık' } }] }),
        )
      }
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const port = (server.address() as any).port
  const cfg = {
    baseUrl: `http://127.0.0.1:${port}/v1`,
    apiKey: 'test',
    model: 'm1',
    temperature: 0.5,
    maxTokens: 100,
  }

  let deltas = ''
  const r1 = await provider.chatStream(
    cfg,
    [{ role: 'user', content: 'selam' }],
    { tools: reg.schemas(reg.list()) },
    { onDelta: (d) => (deltas += d) },
    new AbortController().signal,
  )
  assert.strictEqual(r1.finishReason, 'tool_calls')
  assert.strictEqual(r1.toolCalls[0].name, 'hesap_makinesi')
  assert.strictEqual(JSON.parse(r1.toolCalls[0].arguments).expression, '2+2')
  assert.ok(deltas.includes('Merhaba'))
  ok('SSE akışı + tool_calls toplama')

  const r2 = await provider.chatStream(
    cfg,
    [
      { role: 'user', content: 'selam' },
      {
        role: 'assistant',
        content: 'Merhaba dostum',
        tool_calls: [{ id: 'call1', type: 'function', function: { name: 'hesap_makinesi', arguments: '{"expression":"2+2"}' } }],
      },
      { role: 'tool', tool_call_id: 'call1', content: 'Sonuç: 4' },
    ],
    {},
    { onDelta: () => {} },
    new AbortController().signal,
  )
  assert.strictEqual(r2.finishReason, 'stop')
  assert.ok(r2.content.includes('Sonuç: 4'))
  assert.strictEqual(r2.usage?.promptTokens, 10)
  ok('araç sonucu ile devam + usage')

  const title = await provider.complete(cfg, [{ role: 'user', content: 'başlık' }], new AbortController().signal)
  assert.strictEqual(stripThinkBlocks(title), 'Kısa Başlık')
  ok('complete() + think bloğu temizleme')

  const test = (await provider.testConnection!(cfg))
  assert.ok(test.ok, test.message)
  assert.ok(test.message.includes('2'))
  ok('bağlantı testi (/models)')

  server.close()

  // ---------- Hata eşleme ----------
  const errServer = http.createServer((_req, res) => {
    res.writeHead(401, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: { message: 'bad key' } }))
  })
  await new Promise<void>((r) => errServer.listen(0, '127.0.0.1', r))
  const port2 = (errServer.address() as any).port
  try {
    await provider.chatStream(
      { ...cfg, baseUrl: `http://127.0.0.1:${port2}/v1` },
      [{ role: 'user', content: 'x' }],
      {},
      { onDelta: () => {} },
      new AbortController().signal,
    )
    assert.fail('hata fırlatılmalıydı')
  } catch (err: any) {
    assert.ok(err.message.includes('API anahtarı'), err.message)
  }
  errServer.close()
  ok('hata mesajı Türkçe (401)')

  console.log(`\nTUM TESTLER GECTI: ${passed}`)
  process.exit(0)
}

main().catch((err) => {
  console.error('TEST HATASI:', err)
  process.exit(1)
})
