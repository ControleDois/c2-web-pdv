import { useCallback, useEffect, useState } from 'react'
import { apiGet, ApiError } from '../../lib/api'
import { formatCurrency, formatDateTime } from '../../lib/format'
import { RefreshIcon } from '../icons'

export interface FoodCancellation {
  id: string
  kind: 'item' | 'table'
  moment: string
  description: string
  quantity: number
  total: number
  reason: string | null
  author_name: string | null
  requested_by_client: boolean
  table_number: number
  table_kind: string
  customer_name: string | null
  items?: { name: string; quantity: number; total: number }[]
}

interface CancellationsResponse {
  entries: FoodCancellation[]
  totals: { items_count: number; items_total: number; tables_count: number; tables_total: number }
}

function today() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

// Itens excluídos das mesas e mesas canceladas, com motivo e quem cancelou.
export function CancellationsPanel({ token, companyId }: { token: string; companyId: string }) {
  const [start, setStart] = useState(today)
  const [end, setEnd] = useState(today)
  const [data, setData] = useState<CancellationsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    setError(null)
    apiGet<CancellationsResponse>('/food/cancellations', { companyId, start, end }, token)
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Não foi possível carregar os cancelamentos.'))
      .finally(() => setLoading(false))
  }, [token, companyId, start, end])

  useEffect(() => {
    load()
  }, [load])

  const place = (entry: FoodCancellation) =>
    `${entry.table_kind === 'delivery' ? 'Delivery' : 'Mesa'} ${entry.table_number}${entry.customer_name ? ` · ${entry.customer_name}` : ''}`

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-[11.5px] font-semibold text-[var(--muted)]">
          De
          <input
            type="date"
            value={start}
            onChange={(event) => setStart(event.target.value)}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[13px] text-[var(--ink)]"
          />
        </label>
        <label className="flex flex-col gap-1 text-[11.5px] font-semibold text-[var(--muted)]">
          Até
          <input
            type="date"
            value={end}
            onChange={(event) => setEnd(event.target.value)}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[13px] text-[var(--ink)]"
          />
        </label>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          title="Atualizar"
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] text-[var(--ink-soft)] hover:text-[var(--ink)] disabled:opacity-60"
        >
          <RefreshIcon className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {data && (
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <p className="text-[11.5px] font-semibold text-[var(--muted)]">Itens excluídos</p>
            <p className="text-[16px] font-bold text-[var(--red-500)]">
              {data.totals.items_count} · {formatCurrency(data.totals.items_total)}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <p className="text-[11.5px] font-semibold text-[var(--muted)]">Mesas canceladas</p>
            <p className="text-[16px] font-bold text-[var(--red-500)]">
              {data.totals.tables_count} · {formatCurrency(data.totals.tables_total)}
            </p>
          </div>
        </div>
      )}

      {error && <p className="rounded-xl bg-[var(--red-100)] px-4 py-3 text-[12.5px] font-medium text-[var(--red-500)]">{error}</p>}

      {!loading && data && data.entries.length === 0 && (
        <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-8 text-center text-[13px] text-[var(--muted)]">
          Nenhum cancelamento no período.
        </p>
      )}

      <ul className="flex flex-col gap-2">
        {data?.entries.map((entry) => (
          <li key={entry.id} className="rounded-xl border border-l-4 border-[var(--border)] border-l-[var(--red-500)] bg-[var(--surface)] px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13.5px] font-bold text-[var(--ink)]">
                  <span className="mr-2 rounded-full bg-[var(--red-500)] px-2 py-0.5 text-[10.5px] text-white">
                    {entry.kind === 'table' ? 'MESA CANCELADA' : 'ITEM EXCLUÍDO'}
                  </span>
                  {entry.kind === 'item' ? `${entry.quantity}x ${entry.description}` : place(entry)}
                </p>
                <p className="mt-1 text-[12px] text-[var(--ink-soft)]">
                  {entry.kind === 'item' ? `${place(entry)} · ` : ''}
                  {formatDateTime(entry.moment)}
                  {entry.author_name ? ` · por ${entry.author_name}` : ''}
                </p>
                <p className="mt-0.5 text-[12px] font-semibold text-[var(--red-500)]">
                  Motivo: {entry.reason || '—'}
                  {entry.requested_by_client ? ' · a pedido do cliente' : ''}
                </p>
                {entry.kind === 'table' && entry.items && entry.items.length > 0 && (
                  <p className="mt-0.5 text-[12px] text-[var(--muted)]">
                    {entry.items.map((item) => `${item.quantity}x ${item.name}`).join(', ')}
                  </p>
                )}
              </div>
              <p className="flex-none text-[13.5px] font-bold text-[var(--red-500)]">{formatCurrency(entry.total)}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
