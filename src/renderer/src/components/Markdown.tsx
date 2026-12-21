import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import { useApp } from '../store'
import { IconCheck, IconCopy } from './Icons'

/** hast node'dan düz metni toplar (Kopyala butonu için). */
function nodeText(node: any): string {
  if (!node) return ''
  if (node.type === 'text') return node.value ?? ''
  if (Array.isArray(node.children)) return node.children.map(nodeText).join('')
  return ''
}

function splitThinking(src: string): { thinks: string[]; rest: string } {
  const thinks: string[] = []
  let rest = src.replace(/<think>([\s\S]*?)<\/think>/g, (_m, inner) => {
    thinks.push(String(inner).trim())
    return ''
  })
  const open = rest.indexOf('<think>')
  if (open >= 0) {
    const after = rest.slice(open + '<think>'.length)
    rest = rest.slice(0, open)
    const close = after.indexOf('</think>')
    if (close >= 0) {
      thinks.push(after.slice(0, close).trim())
      rest += after.slice(close + '</think>'.length)
    } else {
      thinks.push(after.trim())
    }
  }
  return { thinks: thinks.filter((t) => t.length > 0), rest }
}

function CodeBlock(props: any) {
  const { node, className, children } = props
  const lang = /language-([\w+#-]+)/.exec(className || '')?.[1] ?? 'kod'
  const [copied, setCopied] = useState(false)
  const raw = nodeText(node)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(raw)
      setCopied(true)
      useApp.getState().toast('success', 'Kod kopyalandı.')
      setTimeout(() => setCopied(false), 1500)
    } catch {
      useApp.getState().toast('error', 'Kopyalama başarısız.')
    }
  }

  return (
    <div className="code-block my-3 overflow-hidden rounded-lg border border-zinc-700">
      <div className="flex items-center justify-between border-b border-zinc-700 bg-zinc-900 px-3 py-1.5">
        <span className="text-xs text-zinc-400">{lang}</span>
        <button
          onClick={copy}
          className="flex items-center gap-1 text-xs text-zinc-300 hover:text-white"
        >
          {copied ? <IconCheck width={13} height={13} /> : <IconCopy width={13} height={13} />}
          {copied ? 'Kopyalandı' : 'Kopyala'}
        </button>
      </div>
      <pre className="overflow-x-auto text-[13px] leading-snug">
        <code className="hljs">{children}</code>
      </pre>
    </div>
  )
}

export function Markdown({ text }: { text: string }) {
  const { thinks, rest } = splitThinking(text)
  const shown = rest.trim().length > 0 ? rest : thinks.length > 0 ? '' : text

  return (
    <div className="md">
      {thinks.length > 0 && (
        <details className="think my-2 rounded-md border border-zinc-700 bg-zinc-900/60 px-3 py-2">
          <summary className="cursor-pointer select-none text-xs font-medium text-zinc-400">
            Düşünme süreci
          </summary>
          <div className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-zinc-400">
            {thinks.join('\n\n')}
          </div>
        </details>
      )}
      {shown.trim().length > 0 && (
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[[rehypeHighlight, { detect: false, ignoreMissing: true }]]}
          components={
            {
              pre: ({ children }: any) => <>{children}</>,
              code: (props: any) => {
                const className = props.className ?? ''
                if (className.includes('language-')) return <CodeBlock {...props} />
                return <code className="rounded bg-zinc-200/80 px-1 py-0.5 text-[0.88em] dark:bg-zinc-800">{props.children}</code>
              },
              a: (props: any) => <a {...props} target="_blank" rel="noreferrer" />,
            } as any
          }
        >
          {shown}
        </ReactMarkdown>
      )}
    </div>
  )
}
