export interface ChunkedFileRef {
  attachmentId: string
  name: string
  chunks: string[]
}

export interface ToolContext {
  chatId: string
  getFileChunks(): ChunkedFileRef[]
}

/**
 * Araç tanımı. Yeni bir araç eklemek için bu klasöre (src/main/tools)
 * `export const tool: ToolDef = {...}` döndüren tek bir dosya eklemek yeterlidir.
 * Dosya derleme sırasında otomatik olarak yüklenir.
 */
export interface ToolDef {
  name: string
  description: string
  parameters: Record<string, unknown>
  execute(args: any, ctx: ToolContext): Promise<string> | string
}
