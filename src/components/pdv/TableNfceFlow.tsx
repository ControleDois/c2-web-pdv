import { useEffect, useState } from 'react'
import {
  fetchNfceDetails,
  fetchNfceQrCode,
  generateNfceFromSale,
  isDuplicateNfceError,
  nfceErrorMessage,
  waitNfceOutcome,
} from '../../lib/nfce'
import { buildNfceDocument, createPrintJob, type PrintDocument } from '../../lib/printing'
import { PrintPreviewModal } from './PrintPreviewModal'

// NFC-e da mesa recebida: pergunta (ajuste "perguntar") ou emite direto ("sempre"), espera a SEFAZ e
// imprime o cupom na impressora de NFC-e (sem impressora, abre a prévia para imprimir pelo navegador).
interface Props {
  token: string
  companyId: string
  saleId: string
  label: string
  ask: boolean
  terminalId?: string | null
  nfcePrinterId?: string | null
  onClose: () => void
}

type State =
  | { step: 'ask' }
  | { step: 'sending'; message: string }
  | { step: 'done'; message: string }
  | { step: 'error'; message: string; canRetry: boolean }

export function TableNfceFlow({ token, companyId, saleId, label, ask, terminalId, nfcePrinterId, onClose }: Props) {
  const [state, setState] = useState<State>(ask ? { step: 'ask' } : { step: 'sending', message: 'Enviando NFC-e…' })
  const [preview, setPreview] = useState<{ title: string; documents: PrintDocument[] } | null>(null)

  async function emit() {
    setState({ step: 'sending', message: 'Enviando NFC-e…' })
    try {
      const result = await generateNfceFromSale(token, saleId, terminalId)
      const nfeId = result.nfe?.id
      if (!nfeId) throw new Error('sem-id')
      setState({ step: 'sending', message: 'Aguardando a autorização da SEFAZ…' })
      const outcome = await waitNfceOutcome(token, nfeId)
      if (!outcome.authorized) {
        setState({ step: 'error', message: outcome.message, canRetry: !outcome.duplicate })
        return
      }
      const [details, qrCode] = await Promise.all([fetchNfceDetails(token, nfeId), fetchNfceQrCode(token, nfeId).catch(() => null)])
      const title = `NFC-e nº ${details.numero} · ${label}`
      const document = buildNfceDocument(details, qrCode?.url ?? null)
      if (nfcePrinterId) {
        try {
          await createPrintJob(token, { company_id: companyId, printer_id: nfcePrinterId, title, payload: document })
          setState({ step: 'done', message: `NFC-e nº ${details.numero} autorizada e enviada para a impressora.` })
          return
        } catch {
          // impressora fora: segue para a prévia
        }
      }
      setState({ step: 'done', message: `NFC-e nº ${details.numero} autorizada.` })
      setPreview({ title, documents: [document] })
    } catch (err) {
      const message = err instanceof Error && err.message === 'sem-id' ? 'Não foi possível enviar a NFC-e.' : nfceErrorMessage(err)
      setState({ step: 'error', message, canRetry: !isDuplicateNfceError(err) })
    }
  }

  useEffect(() => {
    if (!ask) void emit()
    // Só ao abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (preview) {
    return <PrintPreviewModal open title={preview.title} documents={preview.documents} onClose={onClose} />
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        className="w-full max-w-sm rounded-2xl bg-[var(--surface)] p-5 text-center shadow-xl"
        tabIndex={-1}
        ref={(el) => el?.focus()}
        onKeyDown={(event) => {
          if (state.step === 'ask') {
            if (event.key === 'Enter' || event.key.toUpperCase() === 'S') {
              event.preventDefault()
              void emit()
            } else if (event.key === 'Escape' || event.key.toUpperCase() === 'N') {
              event.preventDefault()
              onClose()
            }
          } else if (state.step !== 'sending' && (event.key === 'Escape' || event.key === 'Enter')) {
            event.preventDefault()
            onClose()
          }
        }}
      >
        {state.step === 'ask' && (
          <>
            <p className="text-[14px] font-semibold text-[var(--ink)]">{label} recebida! Emitir NFC-e?</p>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[var(--border)] px-4 py-2 text-[13px] font-semibold text-[var(--ink-soft)]"
              >
                Não (N)
              </button>
              <button type="button" onClick={() => void emit()} className="rounded-xl bg-[var(--blue-500)] px-4 py-2 text-[13px] font-bold text-white">
                Sim (S)
              </button>
            </div>
          </>
        )}
        {state.step === 'sending' && (
          <div className="py-4">
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-[3px] border-[var(--border)] border-t-[var(--blue-500)]" />
            <p className="mt-4 text-[13.5px] font-semibold text-[var(--ink)]">{state.message}</p>
            <p className="mt-1 text-[12px] text-[var(--muted)]">Não feche esta tela.</p>
          </div>
        )}
        {state.step === 'done' && (
          <>
            <p className="text-[14px] font-semibold text-[var(--green-600)]">{state.message}</p>
            <button type="button" onClick={onClose} className="mt-4 rounded-xl bg-[var(--blue-500)] px-5 py-2 text-[13px] font-bold text-white">
              OK
            </button>
          </>
        )}
        {state.step === 'error' && (
          <>
            <p className="text-[14px] font-bold text-[var(--red-500)]">NFC-e não emitida</p>
            <p className="mt-1.5 text-[12.5px] text-[var(--ink-soft)]">{state.message}</p>
            <p className="mt-1.5 text-[11.5px] text-[var(--muted)]">A venda já está registrada; dá para emitir depois pela tela de NFC-e.</p>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[var(--border)] px-4 py-2 text-[13px] font-semibold text-[var(--ink-soft)]"
              >
                Fechar
              </button>
              {state.canRetry && (
                <button type="button" onClick={() => void emit()} className="rounded-xl bg-[var(--blue-500)] px-4 py-2 text-[13px] font-bold text-white">
                  Tentar de novo
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
