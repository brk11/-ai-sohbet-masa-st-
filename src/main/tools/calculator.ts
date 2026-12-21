import type { ToolDef } from './types'

const ALLOWED = /^[\d\s+\-*/().,%]*$/

function safeEval(expr: string): number {
  const cleaned = expr
    .replace(/\^/g, '**')
    .replace(/(\d),(\d)/g, '$1.$2')
    .trim()
  if (!cleaned) throw new Error('İfade boş.')
  if (!ALLOWED.test(cleaned.replace(/\*\*/g, ''))) {
    throw new Error('İfade yalnızca sayılar ve + - * / % ( ) , ^ işaretlerini içerebilir.')
  }
  const fn = new Function(`"use strict"; return (${cleaned});`)
  const result = fn()
  if (typeof result !== 'number' || !Number.isFinite(result)) {
    throw new Error('Sonuç sayısal değil.')
  }
  return result
}

export const tool: ToolDef = {
  name: 'hesap_makinesi',
  description:
    'Matematiksel ifadeleri hesaplar. Desteklenen işleçler: + - * / % ( ) ve ^ (kuvvet). Örnek: (2+3)*4^2',
  parameters: {
    type: 'object',
    properties: {
      expression: { type: 'string', description: 'Hesaplanacak matematiksel ifade' },
    },
    required: ['expression'],
    additionalProperties: false,
  },
  execute: (args) => {
    const expr = String(args?.expression ?? '')
    let result: number
    try {
      result = safeEval(expr)
    } catch (e: any) {
      return `Hesaplanamadı: ${e?.message ?? 'geçersiz ifade'}`
    }
    const formatted = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 10 }).format(result)
    return `Sonuç: ${formatted}`
  },
}
