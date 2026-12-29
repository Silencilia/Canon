import { useEffect, useState } from 'react'
import { t } from '../i18n'

/** Copies what `text` makes. Give it a key that changes with what it copies, so that “Copied” never stands beside something else. */
export function CopyButton({ text, title }: { text: () => string; title?: string }) {
  const [result, setResult] = useState<'copied' | 'failed'>()
  useEffect(() => {
    if (result !== 'copied') return
    const timer = setTimeout(() => setResult(undefined), 2000)
    return () => clearTimeout(timer)
  }, [result])
  const copy = async () => {
    setResult((await copyText(text())) ? 'copied' : 'failed')
  }
  return (
    <span className="copy" role="status">
      {result === 'failed' && <span className="error">{t('The browser did not allow copying.')}</span>}
      <button title={title} onClick={() => void copy()}>{result === 'copied' ? t('Copied') : t('Copy text')}</button>
    </span>
  )
}

/** Some browsers keep the clipboard from a page opened as a file, but still copy what is selected on it. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const focused = document.activeElement as HTMLElement | null
    const area = document.body.appendChild(document.createElement('textarea'))
    area.value = text
    area.style.position = 'fixed'
    area.select()
    const copied = document.execCommand('copy')
    area.remove()
    focused?.focus()
    return copied
  }
}
