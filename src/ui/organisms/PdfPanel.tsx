import type { ReactNode } from 'react'
import { useT } from '@/lib/i18n'
import { canRun, pdfActions, pdfTurns, type PdfAction, type PdfChoice } from '@/lib/pdfActions'
import { Segmented } from '@/ui/atoms'
import { OptionField } from '@/ui/molecules'
import { ActionPanel } from './ActionPanel'

type PdfPanelProps = {
  before?: ReactNode
  choice: PdfChoice
  count: number
  running: boolean
  progress: { done: number; total: number }
  onAction: (action: PdfAction) => void
  onChoice: (choice: PdfChoice) => void
  onRun: () => void
}

export const PdfPanel = ({
  before,
  choice,
  count,
  running,
  progress,
  onAction,
  onChoice,
  onRun,
}: PdfPanelProps) => {
  const t = useT()
  const pdfs = count === 1 ? t('pdf.count.one') : t('pdf.count.many', count)
  const ready = canRun(choice, count)

  return (
    <ActionPanel
      label={t('pdf.label')}
      summary={ready ? t(`pdf.describe.${choice.action}`) : t('pdf.describe.mergeNeedsTwo')}
      runLabel={t(`pdf.run.${choice.action}`, pdfs)}
      running={running}
      progress={progress}
      disabled={!ready}
      onRun={onRun}
      fields={
        <>
          {before}
          <OptionField label={t('action.field')}>
            <Segmented
              label={t('pdf.label')}
              value={choice.action}
              options={pdfActions.map((action) => ({
                value: action,
                label: t(`pdf.${action}`),
              }))}
              onValueChange={onAction}
            />
          </OptionField>
          {choice.action === 'rotate' && (
            <OptionField label={t('pdf.turn.label')}>
              <Segmented
                label={t('pdf.turn.label')}
                value={choice.turn}
                options={pdfTurns.map((turn) => ({ value: turn, label: t(`pdf.turn.${turn}`) }))}
                onValueChange={(turn) => onChoice({ action: 'rotate', turn })}
              />
            </OptionField>
          )}
        </>
      }
    />
  )
}
