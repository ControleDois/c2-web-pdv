import { useCallback, useEffect, useState, type FormEvent } from 'react'
import QRCode from 'qrcode'
import promoImage from '../assets/promo-anual.svg'
import {
  createPromotionPix,
  fetchAnnualPromotion,
  fetchPromotionPayment,
  savePromotionBilling,
  type AnnualPromotion,
  type MissingBillingBody,
  type PromotionBilling,
} from '../lib/annualPromotion'
import { ApiError } from '../lib/api'
import { formatCurrency } from '../lib/format'
import { lookupCep } from '../lib/cep'
import { CheckCircleIcon, ClockIcon, CloseIcon, CopyIcon } from './icons'
import type { AuthCompany, AuthSession } from '../lib/auth'

interface AnnualPromotionNoticeProps {
  session: AuthSession
  company: AuthCompany
  // De quanto em quanto tempo a janela volta a abrir sozinha; sem isso, abre uma vez por sessão.
  reopenMinutes?: number
  onPaid?: (licenseExpiresAt: string | null) => void
}

type Phase = 'offer' | 'data' | 'pix' | 'paid'

const REFRESH_MS = 10 * 60 * 1000
const PAYMENT_CHECK_MS = 5000
const TIME_ZONE = 'America/Cuiaba'
const SUPPORT_LINK = 'https://wa.me/5565992819663?text='

const FIELDS: { key: keyof PromotionBilling; label: string; wide?: boolean; optional?: boolean }[] = [
  { key: 'document', label: 'CNPJ ou CPF', wide: true },
  { key: 'email', label: 'E-mail', wide: true },
  { key: 'zip_code', label: 'CEP' },
  { key: 'number', label: 'Número', optional: true },
  { key: 'address', label: 'Rua', wide: true },
  { key: 'district', label: 'Bairro', wide: true, optional: true },
  { key: 'city', label: 'Cidade' },
  { key: 'state', label: 'UF' },
]

function deadlineText(endsAt: string) {
  return new Date(endsAt).toLocaleDateString('pt-BR', { timeZone: TIME_ZONE, day: '2-digit', month: '2-digit' })
}

function remainingText(endsAt: string, now: number) {
  const minutes = Math.max(0, Math.floor((new Date(endsAt).getTime() - now) / 60_000))
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  if (days > 0) return `${days} dia${days === 1 ? '' : 's'} e ${hours}h`
  return hours > 0 ? `${hours}h e ${minutes % 60}min` : `${minutes} min`
}

// Promoção anual à vista: faixa sempre visível no topo e janela com a economia, que gera e mostra o PIX.
export function AnnualPromotionNotice({ session, company, reopenMinutes, onPaid }: AnnualPromotionNoticeProps) {
  const token = session.token.token
  const storageKey = `c2_annual_promotion_${company.id}`
  const [promotion, setPromotion] = useState<AnnualPromotion | null>(null)
  const [phase, setPhase] = useState<Phase>('offer')
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [missing, setMissing] = useState<string[]>([])
  const [billing, setBilling] = useState<PromotionBilling | null>(null)
  const [licenseUntil, setLicenseUntil] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const openIfDue = useCallback(() => {
    let last = 0
    try {
      last = Number(sessionStorage.getItem(storageKey) || 0)
    } catch {
      // sem armazenamento: abre
    }
    if (!last || (reopenMinutes && Date.now() - last >= reopenMinutes * 60_000)) setOpen(true)
  }, [storageKey, reopenMinutes])

  const load = useCallback(() => {
    if (company.is_master) return
    fetchAnnualPromotion(token, company.id)
      .then((res) => {
        // Sem promoção ativa, mantém na tela só a confirmação de quem acabou de pagar.
        setPromotion((current) => res.promotion ?? (current?.status === 'paid' ? current : null))
        if (res.promotion) openIfDue()
      })
      .catch(() => undefined)
  }, [token, company.id, company.is_master, openIfDue])

  useEffect(() => {
    load()
    const interval = setInterval(load, REFRESH_MS)
    return () => clearInterval(interval)
  }, [load])

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(interval)
  }, [])

  const pix = promotion?.pix_copy_paste ?? null
  useEffect(() => {
    if (!pix) return
    let cancelled = false
    QRCode.toDataURL(pix, { margin: 1, width: 440 })
      .then((url) => {
        if (!cancelled) setQr(url)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [pix])

  const promotionId = promotion?.id
  useEffect(() => {
    if (!open || phase !== 'pix' || !promotionId) return
    const timer = setInterval(() => {
      fetchPromotionPayment(token, company.id, promotionId)
        .then((res) => {
          if (res.promotion.status !== 'paid') return
          setPromotion(res.promotion)
          setLicenseUntil(res.license_expires_at)
          setPhase('paid')
        })
        .catch(() => undefined)
    }, PAYMENT_CHECK_MS)
    return () => clearInterval(timer)
  }, [open, phase, promotionId, token, company.id])

  function close() {
    if (phase === 'paid') {
      setOpen(false)
      setPromotion(null)
      onPaid?.(licenseUntil)
      return
    }
    try {
      sessionStorage.setItem(storageKey, String(Date.now()))
    } catch {
      // sem armazenamento
    }
    setError(null)
    setPhase('offer')
    setOpen(false)
  }

  async function pay() {
    setError(null)
    setOpen(true)
    if (pix) {
      setPhase('pix')
      return
    }
    setBusy(true)
    try {
      const res = await createPromotionPix(token, company.id)
      setPromotion(res.promotion)
      setPhase('pix')
    } catch (err) {
      const body = err instanceof ApiError ? (err.body as MissingBillingBody | null) : null
      if (body?.code === 'E_BILLING_DATA' && body.billing) {
        setMissing(body.missing ?? [])
        setBilling(body.billing)
        setPhase('data')
      } else {
        const refused = err instanceof ApiError && err.status > 0 && err.status < 500
        setError(refused ? err.message : 'Não foi possível gerar o PIX agora. Tente de novo ou chame a gente no WhatsApp.')
      }
    } finally {
      setBusy(false)
    }
  }

  async function fillAddress(zipCode: string) {
    const found = await lookupCep(zipCode)
    if (!found) return
    setBilling((current) =>
      current && {
        ...current,
        address: found.address || current.address,
        district: found.district || current.district,
        city: found.city || current.city,
        state: found.state || current.state,
        code_ibge: found.code_ibge || current.code_ibge,
      }
    )
  }

  function changeField(key: keyof PromotionBilling, raw: string) {
    const value = key === 'zip_code' ? raw.replace(/\D/g, '').slice(0, 8) : key === 'state' ? raw.toUpperCase().slice(0, 2) : raw
    setBilling((current) => current && { ...current, [key]: value })
    if (key === 'zip_code' && value.length === 8) void fillAddress(value)
  }

  async function submitBilling(event: FormEvent) {
    event.preventDefault()
    if (!billing) return
    setBusy(true)
    setError(null)
    try {
      await savePromotionBilling(token, company.id, billing, missing.includes('document'))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível salvar os dados.')
      setBusy(false)
      return
    }
    await pay()
  }

  async function copyPix() {
    if (!pix) return
    try {
      await navigator.clipboard.writeText(pix)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // sem permissão: a pessoa copia pelo campo
    }
  }

  if (!promotion || (phase !== 'paid' && new Date(promotion.ends_at).getTime() < now)) return null

  const percent = `${promotion.discount_percent}%`
  const deadline = deadlineText(promotion.ends_at)
  const support = `${SUPPORT_LINK}${encodeURIComponent(`Olá! Quero pagar o plano anual com ${percent} de desconto (${formatCurrency(promotion.amount)}).`)}`

  return (
    <>
      {phase !== 'paid' && (
        <div className="print-hide flex flex-none flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-gradient-to-r from-[#071d38] via-[#0b4f8f] to-[#1478c4] px-4 py-2.5 text-white">
          <p className="text-[13.5px] font-semibold">
            <span className="mr-2 rounded-md bg-[#ffcf4a] px-2 py-0.5 font-black text-[#3a2500]">{percent} OFF</span>
            Pague o ano à vista e economize {formatCurrency(promotion.savings)}. Só até {deadline}.
          </p>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="rounded-lg bg-white px-3.5 py-1.5 text-[13px] font-bold text-[#0b4f8f] hover:bg-white/90"
          >
            Aproveitar
          </button>
        </div>
      )}

      {open && (
        <div className="print-hide fixed inset-0 z-[85] flex items-center justify-center bg-black/60 p-3 sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Promoção do plano anual"
            className="relative max-h-[96dvh] w-full max-w-[720px] overflow-y-auto rounded-2xl bg-[var(--surface)] shadow-2xl"
          >
            <button
              type="button"
              onClick={close}
              aria-label="Fechar"
              className="absolute top-3 right-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white hover:bg-black/65"
            >
              <CloseIcon className="h-5 w-5" />
            </button>
            {(phase === 'offer' || phase === 'paid') && (
              <img src={promoImage} alt={`Plano anual com ${percent} de desconto`} className="block w-full" />
            )}

            <div className="p-5 sm:p-6">
              {phase === 'offer' && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="flex flex-col justify-center">
                      <p className="text-[13px] text-[var(--ink-soft)]">
                        {promotion.months} mensalidades de {formatCurrency(promotion.monthly_fee)}
                      </p>
                      <p className="text-[17px] text-[var(--muted)] line-through">{formatCurrency(promotion.full_amount)}</p>
                      <p className="mt-1 text-[13px] font-semibold text-[var(--ink)]">À vista no PIX por</p>
                      <p className="text-[34px] leading-tight font-black text-[var(--ink)]">{formatCurrency(promotion.amount)}</p>
                    </div>
                    <div className="flex flex-col items-center justify-center rounded-xl bg-[var(--green-100)] p-4 text-center">
                      <p className="text-[13px] font-bold tracking-wide text-[var(--green-600)] uppercase">Você economiza</p>
                      <p className="text-[34px] leading-tight font-black text-[var(--green-600)]">{formatCurrency(promotion.savings)}</p>
                    </div>
                  </div>
                  <p className="mt-4 flex items-center justify-center gap-2 text-[13px] font-semibold text-[var(--amber-500)]">
                    <ClockIcon className="h-4 w-4 flex-none" />
                    Somente até {deadline}: faltam {remainingText(promotion.ends_at, now)}
                  </p>
                  {error && (
                    <p className="mt-3 rounded-lg bg-[var(--red-100)] px-3 py-2 text-[13px] font-medium text-[var(--red-500)]">
                      {error}{' '}
                      <a href={support} target="_blank" rel="noreferrer" className="font-bold underline">
                        Abrir WhatsApp
                      </a>
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void pay()}
                    className="mt-4 w-full rounded-xl bg-[var(--blue-500)] py-3.5 text-[16px] font-bold text-white hover:bg-[var(--blue-700)] disabled:opacity-60"
                  >
                    {busy ? 'Gerando o PIX…' : `Pagar ${formatCurrency(promotion.amount)} com PIX`}
                  </button>
                  <button
                    type="button"
                    onClick={close}
                    className="mt-1 w-full py-2 text-[13px] font-semibold text-[var(--ink-soft)] hover:text-[var(--ink)]"
                  >
                    Agora não
                  </button>
                </>
              )}

              {phase === 'data' && billing && (
                <form onSubmit={(event) => void submitBilling(event)}>
                  <h2 className="pr-10 text-[18px] font-bold text-[var(--ink)]">Falta pouco para gerar o PIX</h2>
                  <p className="mt-1 text-[13px] text-[var(--ink-soft)]">O banco pede estes dados da empresa. Confira e complete.</p>
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    {FIELDS.filter((field) => field.key !== 'document' || missing.includes('document')).map((field) => (
                      <label key={field.key} className={`text-[12px] font-semibold text-[var(--ink-soft)] ${field.wide ? 'col-span-2' : ''}`}>
                        {field.label}
                        {field.optional && ' (opcional)'}
                        <input
                          required={!field.optional}
                          type={field.key === 'email' ? 'email' : 'text'}
                          inputMode={field.key === 'zip_code' || field.key === 'document' ? 'numeric' : undefined}
                          pattern={field.key === 'zip_code' ? '\\d{8}' : field.key === 'state' ? '[A-Z]{2}' : undefined}
                          title={field.key === 'zip_code' ? '8 números' : field.key === 'state' ? 'Sigla do estado, como MT' : undefined}
                          value={billing[field.key]}
                          onChange={(event) => changeField(field.key, event.target.value)}
                          className="mt-1 block w-full rounded-lg border border-[var(--muted)]/40 bg-[var(--surface)] px-3 py-2 text-[14px] font-normal text-[var(--ink)] outline-none focus:border-[var(--blue-500)]"
                        />
                      </label>
                    ))}
                  </div>
                  {error && <p className="mt-3 rounded-lg bg-[var(--red-100)] px-3 py-2 text-[13px] font-medium text-[var(--red-500)]">{error}</p>}
                  <button
                    type="submit"
                    disabled={busy}
                    className="mt-4 w-full rounded-xl bg-[var(--blue-500)] py-3 text-[15px] font-bold text-white hover:bg-[var(--blue-700)] disabled:opacity-60"
                  >
                    {busy ? 'Gerando o PIX…' : 'Gerar PIX'}
                  </button>
                </form>
              )}

              {phase === 'pix' && pix && (
                <div className="grid items-center gap-5 sm:grid-cols-[240px_minmax(0,1fr)]">
                  <div className="mx-auto h-[240px] w-[240px] rounded-xl border border-[var(--border)] bg-white p-2">
                    {qr && <img src={qr} alt="QR Code do PIX" className="h-full w-full" />}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[18px] font-bold text-[var(--ink)] sm:pr-10">Pague com PIX</h2>
                    <p className="text-[30px] leading-tight font-black text-[var(--ink)]">{formatCurrency(promotion.amount)}</p>
                    <p className="text-[13px] font-semibold text-[var(--green-600)]">Economia de {formatCurrency(promotion.savings)} no ano</p>
                    <p className="mt-2 text-[13px] text-[var(--ink-soft)]">
                      Leia o QR Code no app do banco ou copie o código. Pague até {deadline}.
                    </p>
                    <p className="mt-3 max-h-16 overflow-y-auto rounded-lg bg-[var(--page)] px-3 py-2 text-[11.5px] break-all text-[var(--ink-soft)]">{pix}</p>
                    <button
                      type="button"
                      onClick={() => void copyPix()}
                      className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--blue-500)] py-3 text-[14px] font-bold text-white hover:bg-[var(--blue-700)]"
                    >
                      <CopyIcon className="h-4 w-4" />
                      {copied ? 'Código copiado!' : 'Copiar código PIX'}
                    </button>
                    <p className="mt-3 flex items-center gap-2 text-[12px] text-[var(--muted)]">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--amber-500)]" />
                      Aguardando o pagamento…
                    </p>
                  </div>
                </div>
              )}

              {phase === 'paid' && (
                <div className="flex flex-col items-center gap-2 text-center">
                  <CheckCircleIcon className="h-12 w-12 text-[var(--green-600)]" />
                  <h2 className="text-[20px] font-bold text-[var(--ink)]">Pagamento confirmado!</h2>
                  <p className="text-[14px] text-[var(--ink-soft)]">
                    Você economizou {formatCurrency(promotion.savings)}.
                    {licenseUntil && ` Seu sistema está liberado até ${new Date(licenseUntil).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}.`}
                  </p>
                  <button
                    type="button"
                    onClick={close}
                    className="mt-3 rounded-xl bg-[var(--blue-500)] px-6 py-3 text-[14px] font-bold text-white hover:bg-[var(--blue-700)]"
                  >
                    Continuar usando
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
