// Espelha o modelo local usado pelo PDV Food do Angular (c2-web-client) —
// um único documento por mesa, tudo aninhado (sem stores separadas pra
// orders/items/partials/sales/audit).

export type TableStatus = 'open_empty' | 'open_with_items' | 'closed' | 'canceled'

export interface FoodBaseLocal {
  id: string
  companyId: string
  user_id: string | null
  synchronized: 'S' | 'N'
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export interface FoodTableItem extends FoodBaseLocal {
  item: number
  product_id: string
  code: string
  product_code: string
  name: string
  quantity: number
  unit_value: number
  unit_price: number
  sub_total: number
  total: number
  removed: boolean
  selected: boolean
  pending_print: boolean
  // Lançado no PDV e ainda na tela: só vai para a produção quando o operador sai da mesa.
  print_hold?: boolean
  // Pedido (lançamento) a que o item pertence: o servidor liga um ao outro por este id.
  food_order_id?: string
  // Pago num recebimento por itens (a mesa continua aberta com o resto).
  is_received?: boolean
  observation?: string
  author: string
  author_name: string
}

export interface FoodTableOrderItemRef {
  item: number
  code: string
  product_code: string
  name: string
  quantity: number
}

export interface FoodTableOrder extends FoodBaseLocal {
  moment: string
  author: string
  author_name: string
  items: FoodTableOrderItemRef[]
}

export interface FoodTablePayment {
  form_payment: number
  amount: number
  // Crediário: vira parcelas em aberto do cliente da mesa quando a venda é gerada.
  credit?: { installments: number; first_due: string }
}

export interface FoodTablePartial extends FoodBaseLocal {
  moment: string
  description: string
  received: number
  author: string
  author_name: string
  item_ids: string[]
  payments?: FoodTablePayment[]
}

export interface FoodTableSale extends FoodBaseLocal {
  moment: string
  table_number: number
  subtotal: number
  partial: number
  total: number
  author: string
  author_name: string
  payment_method?: number
  payments?: FoodTablePayment[]
}

export type FoodAuditType = 'default' | 'success' | 'danger' | 'warning'

export interface FoodAudit extends FoodBaseLocal {
  moment: string
  description: string
  reason: string
  author: string
  author_name: string
  type: FoodAuditType
  requested_by_client: boolean
}

export type DeliveryOrderStatus =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'out_for_delivery'
  | 'ready_for_pickup'
  | 'completed'
  | 'canceled'

// Dados que só a 99Food manda.
export interface ExternalOrderDetails {
  delivered_by: 'store' | 'platform' | 'pickup'
  paid_online: boolean
  amount_to_collect: number
  change_for: number
  change: number
  service_fee: number
  other_fees: number
  discount_store: number
  discount_platform: number
  locator: string | null
  handover_url: string | null
  pickup_code: string | null
  contact_phone: string | null
  need_cutlery: boolean
  unlinked_items: string[]
  courier_name?: string | null
  courier_phone?: string | null
  canceled_by?: string | null
  alert?: string | null
}

export interface FoodTableDeliveryOrder {
  id: string
  fulfillment_type: string
  payment_method: string
  status: DeliveryOrderStatus
  delivery_fee: number
  total: number
  /** 'own' (delivery da loja) | 'ifood' | '99food' */
  origin?: string
  /** UUID do pedido no iFood (só pedidos do iFood) */
  external_order_id?: string | null
  /** Número do pedido que aparece pro cliente/lojista no iFood (ex: 1831) */
  external_display_id?: string | null
  external_details?: ExternalOrderDetails | null
}

export function isIfoodOrder(table: FoodTable): boolean {
  return table.delivery_order?.origin === 'ifood'
}

export function isNnfoodOrder(table: FoodTable): boolean {
  return table.delivery_order?.origin === '99food'
}

/** Pedido de aplicativo (iFood ou 99Food): status e cancelamento passam pela API deles. */
export function marketplaceName(table: FoodTable): 'iFood' | '99Food' | null {
  return isIfoodOrder(table) ? 'iFood' : isNnfoodOrder(table) ? '99Food' : null
}

export interface FoodTable extends FoodBaseLocal {
  number: number
  status: TableStatus
  opened_at: string
  closed_at: string | null
  last_order_at: string | null
  items: FoodTableItem[]
  orders: FoodTableOrder[]
  partials: FoodTablePartial[]
  sales: FoodTableSale[]
  audit: FoodAudit[]
  delivery_order?: FoodTableDeliveryOrder | null
  // 'delivery' = delivery lançado no PDV (sem app de delivery)
  kind?: 'table' | 'delivery'
  // Nome do cliente para identificar a mesa; no delivery, também telefone, endereço e taxa
  customer_name?: string | null
  customer_phone?: string | null
  delivery_address?: string | null
  delivery_fee?: number
  // Cliente escolhido no recebimento (venda, crediário e NFC-e) e o CPF/CNPJ que sai na nota.
  people_id?: string | null
  people_name?: string | null
  consumer_document?: string | null
  // Motivo da última recusa do servidor ao sincronizar (só local; limpa quando passa).
  sync_error?: string | null
}

export const DELIVERY_TABLE_MIN = 9000
export const DELIVERY_TABLE_MAX = 9999

export function isDeliveryTable(table: FoodTable): boolean {
  if (table.kind === 'delivery') return true
  return Boolean(table.delivery_order) || (table.number >= DELIVERY_TABLE_MIN && table.number <= DELIVERY_TABLE_MAX)
}

export function activeItems(table: FoodTable): FoodTableItem[] {
  return table.items.filter((item) => !item.removed)
}

export const PAYMENT_METHODS: { value: number; label: string }[] = [
  { value: 9, label: 'Dinheiro' },
  { value: 2, label: 'Débito' },
  { value: 1, label: 'Crédito' },
  { value: 10, label: 'PIX' },
]

export function newLocalId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}
