import fs from 'node:fs'
import path from 'node:path'
import type { OpenAITool } from '../providers/types'
import type { ToolDef, ToolContext } from './types'

/**
 * Araç kayıt defteri.
 *
 * dist/electron/tools klasöründeki her .js dosyası bir araç olarak yüklenir
 * (`export const tool: ToolDef = {...}`). Derleme betiği (scripts/build-main.mjs)
 * src/main/tools klasöründeki her araç dosyasını otomatik olarak buraya derler;
 * böylece yeni araç eklemek için tek bir dosya yazmak yeterlidir.
 */
export class ToolRegistry {
  private tools = new Map<string, ToolDef>()

  constructor(private dir: string) {
    this.discover()
  }

  private discover(): void {
    let files: string[] = []
    try {
      files = fs.readdirSync(this.dir).filter((f) => f.endsWith('.js'))
    } catch {
      return
    }
    for (const f of files) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const mod = require(path.join(this.dir, f))
        const t: ToolDef | undefined = mod?.tool ?? mod?.default
        if (t && t.name && typeof t.execute === 'function' && t.description && t.parameters) {
          this.tools.set(t.name, t)
        }
      } catch (err) {
        console.error(`[tools] ${f} yüklenemedi:`, err)
      }
    }
  }

  list(): ToolDef[] {
    return [...this.tools.values()]
  }

  get(name: string): ToolDef | undefined {
    return this.tools.get(name)
  }

  schemas(defs?: ToolDef[]): OpenAITool[] {
    return (defs ?? this.list()).map((t) => ({
      type: 'function' as const,
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }))
  }

  async execute(name: string, args: any, ctx: ToolContext): Promise<string> {
    const t = this.tools.get(name)
    if (!t) throw new Error(`Bilinmeyen araç: ${name}`)
    return await t.execute(args, ctx)
  }
}
