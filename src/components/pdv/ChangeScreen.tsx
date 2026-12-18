import { useEffect, useRef, useState } from 'react'
import { formatCurrency } from '../../lib/format'

// Tela cheia com o troco, para o operador ver e separar o dinheiro antes da próxima venda.
// Fecha sozinha depois de alguns segundos, ou com Enter / Esc / toque.

const SECONDS = 10

interface ChangeScreenProps {
  change: number
  received: number
  total: number
  onClose: () => void
}

export function ChangeScreen({ change, received, total, onClose }: ChangeScreenProps) {
  const [left, setLeft] = useState(SECONDS)
  const closedRef = useRef(false)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  function close() {
    if (closedRef.current) return
    closedRef.current = true
    onCloseRef.current()
  }

  useEffect(() => {
    const timer = window.setInterval(() => setLeft((value) => value - 1), 1000)
    // Captura antes de qualquer outra tela (pergunta da NFC-e, atalhos do PDV): nada passa por baixo.
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopImmediatePropagation()
      if (['Enter', 'Escape', ' ', 'F4'].includes(event.key)) close()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('keydown', onKey, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (left <= 0) close()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left])

  return (
    <div
      onClick={close}
      className="fixed inset-0 z-[80] flex cursor-pointer flex-col items-center justify-center bg-[#0b3d2c] p-6 text-center text-white"
    >
      <p className="text-[clamp(22px,4vw,40px)] font-bold tracking-[0.2em] text-emerald-200 uppercase">Troco</p>
      <p className="mt-2 text-[clamp(64px,16vw,200px)] leading-none font-black tracking-tight tabular-nums">
        {formatCurrency(change)}
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-x-10 gap-y-2 text-[clamp(16px,2.2vw,24px)] text-emerald-100">
        <span>
          Total <strong className="text-white">{formatCurrency(total)}</strong>
        </span>
        <span>
          Recebido <strong className="text-white">{formatCurrency(received)}</strong>
        </span>
      </div>
      <div className="mt-10 h-2 w-full max-w-md overflow-hidden rounded-full bg-white/15">
        <div
          className="h-full rounded-full bg-emerald-300 transition-[width] duration-1000 ease-linear"
          style={{ width: `${(Math.max(left, 0) / SECONDS) * 100}%` }}
        />
      </div>
      <p className="mt-3 text-[clamp(13px,1.6vw,17px)] text-emerald-100">
        Continua em {Math.max(left, 0)}s · Enter ou toque para continuar agora
      </p>
    </div>
  )
}
