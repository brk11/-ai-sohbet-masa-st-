import { useEffect, useState } from 'react'
import { useApp } from '../store'

export function DropOverlay() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')

    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth++
      setVisible(true)
    }
    const onOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setVisible(false)
    }
    const onDrop = (e: DragEvent) => {
      e.preventDefault()
      depth = 0
      setVisible(false)
      const files = Array.from(e.dataTransfer?.files ?? [])
      if (files.length > 0) void useApp.getState().addFiles(files)
    }

    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragover', onOver)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [])

  if (!visible) return null

  return (
    <div className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center bg-indigo-950/50 backdrop-blur-sm">
      <div className="m-6 flex h-[calc(100%-3rem)] w-[calc(100%-3rem)] flex-col items-center justify-center rounded-2xl border-4 border-dashed border-indigo-400">
        <div className="text-lg font-semibold text-white">Dosyaları buraya bırakın</div>
        <div className="mt-1 text-sm text-indigo-200">
          txt, md, pdf, docx, csv, json, kod dosyaları ve resimler desteklenir
        </div>
      </div>
    </div>
  )
}
