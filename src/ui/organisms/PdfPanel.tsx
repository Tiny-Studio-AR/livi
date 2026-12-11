import type { ReactNode } from 'react'
import { useT } from '@/lib/i18n'
import {
  canRun,
  pdfActions,
  pdfLevels,
  pdfTargets,
  pdfTurns,
  type PdfAction,
  type PdfChoice,
} from '@/lib/pdfActions'
import { Segmented } from '@/ui/atoms'
import { OptionField } from '@/ui/molecules'
import { ActionPanel } from './ActionPanel'

type PdfPanelProps = {
  before?: ReactNode
  /** Opciones extra debajo de la acción. */
  after?: ReactNode
  /** Resumen y estado propios de la acción, si los tiene (Páginas). */
  status?: { summary: string; ready: boolean }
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
  after,
  status,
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
  const ready = status ? status.ready : canRun(choice, count)
  const summary = status
    ? status.summary
    : ready
      ? t(
          choice.action === 'convert'
            ? `pdf.describe.convert.${choice.to}`
            : `pdf.describe.${choice.action}`,
        )
      : t('pdf.describe.mergeNeedsTwo')

  return (
    <ActionPanel
      label={t('pdf.label')}
      summary={summary}
      runLabel={t(`pdf.run.${choice.action}`, pdfs)}
      running={running}
      progress={status ? undefined : progress}
      busyLabel={t('pages.saving')}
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
          {after}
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
          {choice.action === 'compress' && (
            <OptionField label={t('pdf.level.label')}>
              <Segmented
                label={t('pdf.level.label')}
                value={choice.level}
                options={pdfLevels.map((level) => ({
                  value: level,
                  label: t(`pdf.level.${level}`),
                }))}
                onValueChange={(level) => onChoice({ action: 'compress', level })}
              />
            </OptionField>
          )}
          {choice.action === 'convert' && (
            <OptionField label={t('pdf.to.label')}>
              <Segmented
                label={t('pdf.to.label')}
                value={choice.to}
                options={pdfTargets.map((to) => ({ value: to, label: t(`pdf.to.${to}`) }))}
                onValueChange={(to) => onChoice({ action: 'convert', to })}
              />
            </OptionField>
          )}
        </>
      }
    />
  )
}
