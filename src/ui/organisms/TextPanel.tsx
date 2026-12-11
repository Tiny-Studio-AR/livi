import type { ReactNode } from 'react'
import { useT } from '@/lib/i18n'
import { ActionPanel } from './ActionPanel'

type TextPanelProps = {
  before?: ReactNode
  count: number
  running: boolean
  progress: { done: number; total: number }
  onRun: () => void
}

/** Textos sueltos: por ahora, una sola acción. */
export const TextPanel = ({ before, count, running, progress, onRun }: TextPanelProps) => {
  const t = useT()
  const texts = count === 1 ? t('text.count.one') : t('text.count.many', count)
  return (
    <ActionPanel
      label={t('text.label')}
      fields={before}
      summary={t('text.describe')}
      runLabel={t('text.run', texts)}
      running={running}
      progress={progress}
      onRun={onRun}
    />
  )
}
