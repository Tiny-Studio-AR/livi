import { useT, type MessageKey } from '@/lib/i18n'

const steps: [title: MessageKey, body: MessageKey][] = [
  ['how.1.title', 'how.1.body'],
  ['how.2.title', 'how.2.body'],
  ['how.3.title', 'how.3.body'],
]

/** Cómo se usa Livi, en el orden en que se hace. Va en la bienvenida y en la lista vacía. */
export const HowSteps = () => {
  const t = useT()
  return (
    <ol className="m-0 flex list-none flex-col gap-4 p-0">
      {steps.map(([title, body], index) => (
        <li key={title} className="flex gap-3.5">
          <span
            className="flex size-6 shrink-0 items-center justify-center rounded-full border border-line-strong text-[13px] text-text-soft tabular-nums"
            aria-hidden
          >
            {index + 1}
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[14px] leading-6 font-medium text-text">{t(title)}</span>
            <span className="text-[13px] text-pretty text-text-soft">{t(body)}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}
