import { useEffect, useRef, useState, type ReactNode } from 'react'
import { HelpCircleIcon } from '../icons'

// Padrão de pergunta do PDV: ícone, texto e Sim/Não. Teclado: ← → (ou Tab) troca a opção,
// Enter confirma a destacada, S = sim, N ou Esc = não. Responde uma vez só (Enter repetido não duplica).
interface AskDialogProps {
  title: string
  message?: ReactNode
  children?: ReactNode
  yesLabel?: string
  noLabel?: string
  // Opção destacada ao abrir (padrão: Sim)
  defaultChoice?: 'yes' | 'no'
  danger?: boolean
  zIndex?: number
  onYes: () => void
  onNo: () => void
}

export function AskDialog({
  title,
  message,
  children,
  yesLabel = 'Sim',
  noLabel = 'Não',
  defaultChoice = 'yes',
  danger = false,
  zIndex = 50,
  onYes,
  onNo,
}: AskDialogProps) {
  const [choice, setChoice] = useState<'yes' | 'no'>(defaultChoice)
  const answered = useRef(false)
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    boxRef.current?.focus()
  }, [])

  function answer(value: 'yes' | 'no') {
    if (answered.current) return
    answered.current = true
    if (value === 'yes') onYes()
    else onNo()
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const key = event.key
    const upper = key.length === 1 ? key.toUpperCase() : key
    let handled = true
    if (key === 'ArrowLeft' || key === 'ArrowUp') setChoice('no')
    else if (key === 'ArrowRight' || key === 'ArrowDown') setChoice('yes')
    else if (key === 'Tab') setChoice((current) => (current === 'yes' ? 'no' : 'yes'))
    else if (key === 'Enter' || key === ' ') {
      if (!event.repeat) answer(choice)
    } else if (upper === 'S') answer('yes')
    else if (upper === 'N' || key === 'Escape') answer('no')
    else handled = false
    if (handled) {
      event.preventDefault()
      event.stopPropagation()
    }
  }

  const base =
    'flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-[14px] font-bold transition focus:outline-none'
  const yesActive = danger ? 'bg-[var(--red-500)] text-white shadow-lg' : 'bg-[var(--blue-500)] text-white shadow-lg'
  const idle = 'bg-[var(--page)] text-[var(--ink-soft)] hover:text-[var(--ink)]'
  const ring = 'ring-2 ring-offset-2 ring-offset-[var(--surface)]'

  return (
    <div
      className="fixed inset-0 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px] print-hide"
      style={{ zIndex }}
    >
      <div
        ref={boxRef}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        onKeyDown={onKeyDown}
        className="w-full max-w-sm rounded-3xl bg-[var(--surface)] px-6 pt-7 pb-6 text-center shadow-2xl outline-none focus:outline-none"
      >
        <div
          className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${
            danger ? 'bg-[var(--red-100)] text-[var(--red-500)]' : 'bg-[var(--blue-100)] text-[var(--blue-500)]'
          }`}
        >
          <HelpCircleIcon className="h-8 w-8" />
        </div>
        <p className="mt-4 text-[17px] leading-snug font-bold text-[var(--ink)]">{title}</p>
        {message && <div className="mt-1.5 text-[13px] text-[var(--ink-soft)]">{message}</div>}
        {children && <div className="mt-3">{children}</div>}
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            tabIndex={-1}
            onMouseEnter={() => setChoice('no')}
            onClick={() => answer('no')}
            className={`${base} ${choice === 'no' ? `bg-[var(--ink-soft)] text-[var(--surface)] ${ring} ring-[var(--ink-soft)]` : idle}`}
          >
            {noLabel}
            <kbd className="rounded-md bg-black/15 px-1.5 text-[11px] font-semibold">N</kbd>
          </button>
          <button
            type="button"
            tabIndex={-1}
            onMouseEnter={() => setChoice('yes')}
            onClick={() => answer('yes')}
            className={`${base} ${choice === 'yes' ? `${yesActive} ${ring} ${danger ? 'ring-[var(--red-500)]' : 'ring-[var(--blue-500)]'}` : idle}`}
          >
            {yesLabel}
            <kbd className="rounded-md bg-black/15 px-1.5 text-[11px] font-semibold">S</kbd>
          </button>
        </div>
        <p className="mt-3 text-[11px] text-[var(--muted)]">← → escolhe · Enter confirma</p>
      </div>
    </div>
  )
}
