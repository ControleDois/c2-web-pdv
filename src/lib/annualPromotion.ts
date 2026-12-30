import { apiGet, apiPost, apiPut } from './api'

// Promoção de pagamento anual à vista, oferecida pela matriz só para a empresa escolhida.
export interface AnnualPromotion {
  id: string
  status: 'active' | 'paid' | 'expired' | 'canceled'
  monthly_fee: number
  months: number
  discount_percent: number
  full_amount: number
  amount: number
  savings: number
  ends_at: string
  pix_copy_paste: string | null
}

export interface PromotionBilling {
  document: string
  email: string
  zip_code: string
  address: string
  number: string
  district: string
  city: string
  state: string
  complement: string
  code_ibge: string
}

// Corpo do erro quando falta algum dado que o banco exige do pagador.
export interface MissingBillingBody {
  code?: string
  missing?: string[]
  billing?: PromotionBilling
}

export const fetchAnnualPromotion = (token: string, companyId: string) =>
  apiGet<{ promotion: AnnualPromotion | null }>('/subscription/annual-promotion', { companyId }, token)

export const createPromotionPix = (token: string, companyId: string) =>
  apiPost<{ promotion: AnnualPromotion }>('/subscription/annual-promotion/pix', { company_id: companyId }, token)

export const fetchPromotionPayment = (token: string, companyId: string, id: string) =>
  apiGet<{ promotion: AnnualPromotion; license_expires_at: string | null }>(
    `/subscription/annual-promotion/${id}/payment`,
    { companyId },
    token
  )

// O documento só vai quando estava faltando: reenviar o que já existe pode acusar cadastro repetido.
export const savePromotionBilling = (token: string, companyId: string, billing: PromotionBilling, withDocument: boolean) => {
  const { document, email, ...fields } = billing
  const address = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value.trim() || null]))
  return apiPut<unknown>(
    '/subscription/billing-data',
    { company_id: companyId, email: email.trim(), address, ...(withDocument ? { document: document.replace(/\D/g, '') } : {}) },
    token
  )
}
