import { useEffect, useState } from 'react'
import { isValidConsumerDocument } from '../../lib/document'
import { formatDocument } from '../../lib/formatDocument'
import { searchAnyPeople, type PersonRecord } from '../../lib/people'
import { CloseIcon, SearchIcon, UserIcon } from '../icons'

// Cliente da venda no recebimento: um cliente do cadastro (sai na venda, no crediário e na NFC-e)
// ou só o CPF/CNPJ na nota. Sem nada = consumidor.
export interface SaleCustomer {
  client: PersonRecord | null
  document: string
}

interface Props {
  token: string
  companyId: string
  value: SaleCustomer
  onChange: (value: SaleCustomer) => void
}

export function SaleCustomerSummary({ value, onEdit }: { value: SaleCustomer; onEdit: () => void }) {
  const label = value.client
    ? value.client.name
    : value.document
      ? `CPF na nota: ${formatDocument(value.document)}`
      : 'Consumidor (sem CPF na nota)'
  return (
    <button
      type="button"
      onClick={onEdit}
      className="mb-3 flex w-full items-center gap-2.5 rounded-xl border border-[var(--border)] px-3 py-2 text-left hover:bg-[var(--page)]"
    >
      <UserIcon className="h-4 w-4 flex-none text-[var(--blue-700)]" />
      <span className="min-w-0 flex-1">
        <span className="block text-[10.5px] font-semibold text-[var(--muted)] uppercase">Cliente / CPF na nota</span>
        <span className="block truncate text-[13px] font-bold text-[var(--ink)]">{label}</span>
      </span>
      <span className="flex-none text-[12px] font-bold text-[var(--blue-700)]">{value.client || value.document ? 'Trocar' : 'Informar'}</span>
    </button>
  )
}

export function SaleCustomerModal({ token, companyId, value, onChange, onClose }: Props & { onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PersonRecord[]>([])
  const [searching, setSearching] = useState(false)
  const [cpf, setCpf] = useState(value.document ? formatDocument(value.document) : '')
  const [cpfError, setCpfError] = useState<string | null>(null)

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([])
      return
    }
    setSearching(true)
    const timer = setTimeout(() => {
      searchAnyPeople(token, companyId, query.trim())
        .then(setResults)
        .catch(() => setResults([]))
        .finally(() => setSearching(false))
    }, 250)
    return () => clearTimeout(timer)
  }, [query, token, companyId])

  function pick(person: PersonRecord) {
    const digits = String(person.document || '').replace(/\D/g, '')
    onChange({ client: person, document: isValidConsumerDocument(digits) ? digits : '' })
    onClose()
  }

  function confirmCpf() {
    const digits = cpf.replace(/\D/g, '')
    if (digits && !isValidConsumerDocument(digits)) {
      setCpfError('CPF ou CNPJ inválido. Confira os números.')
      return
    }
    onChange({ client: null, document: digits })
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center sm:p-4"
      onClick={onClose}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onClose()
        }
      }}
    >
      <div
        className="flex max-h-[90svh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-3xl bg-[var(--surface)] shadow-2xl sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
          <p className="text-[14.5px] font-bold text-[var(--ink)]">Cliente da venda</p>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--page)]">
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <p className="mb-1.5 text-[12px] font-semibold text-[var(--ink-soft)]">Buscar cliente cadastrado</p>
          <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-2.5">
            <SearchIcon className="h-4 w-4 text-[var(--muted)]" />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Nome, CPF/CNPJ ou telefone"
              className="w-full bg-transparent text-[13.5px] text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none"
            />
          </div>
          {searching && <p className="mt-2 text-[12px] text-[var(--muted)]">Buscando…</p>}
          {results.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1">
              {results.map((person) => (
                <li key={person.id}>
                  <button
                    type="button"
                    onClick={() => pick(person)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left hover:bg-[var(--blue-100)]"
                  >
                    <span className="truncate text-[13.5px] font-semibold text-[var(--ink)]">{person.name}</span>
                    {person.document && <span className="flex-none text-[12px] text-[var(--muted)]">{formatDocument(String(person.document))}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!searching && query.trim().length >= 2 && results.length === 0 && (
            <p className="mt-2 text-[12px] text-[var(--muted)]">Ninguém encontrado. Use o CPF na nota abaixo.</p>
          )}

          <p className="mt-5 mb-1.5 text-[12px] font-semibold text-[var(--ink-soft)]">Ou só o CPF/CNPJ na nota</p>
          <div className="flex gap-2">
            <input
              value={cpf}
              inputMode="numeric"
              onChange={(event) => {
                setCpf(event.target.value.replace(/[^\d./-]/g, ''))
                setCpfError(null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  confirmCpf()
                }
              }}
              placeholder="000.000.000-00"
              className="min-w-0 flex-1 rounded-xl border border-[var(--border)] px-3 py-2.5 text-[14px] text-[var(--ink)] focus:outline-none"
            />
            <button type="button" onClick={confirmCpf} className="flex-none rounded-xl bg-[var(--blue-500)] px-4 text-[13px] font-bold text-white">
              Usar
            </button>
          </div>
          {cpfError && <p className="mt-2 text-[12.5px] font-medium text-[var(--red-500)]">{cpfError}</p>}

          {(value.client || value.document) && (
            <button
              type="button"
              onClick={() => {
                onChange({ client: null, document: '' })
                onClose()
              }}
              className="mt-5 w-full rounded-xl border border-[var(--border)] py-2.5 text-[13px] font-semibold text-[var(--ink-soft)]"
            >
              Voltar para consumidor (sem CPF)
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
