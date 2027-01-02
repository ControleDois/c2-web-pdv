import { fetchProducts } from './products'
import { replaceProducts, type LocalProduct } from './db'

const PAGE_SIZE = 100

// Uma atualização por vez: a automática não começa enquanto outra (manual ou automática) da mesma empresa roda.
let current: { companyId: string } | null = null
// Empresa do último download pedido: é a única que pode gravar o catálogo.
let wantedCompanyId = ''

export function isCatalogSyncing(companyId: string) {
  return current?.companyId === companyId
}

export interface CatalogProgress {
  page: number
  totalPages: number
  downloaded: number
  total: number
}

// Baixa o catálogo inteiro (página por página) e só então troca a base local, pra busca de produto
// funcionar offline durante o atendimento. Usado na primeira abertura, no botão de Ajustes e na
// atualização automática em segundo plano.
export async function downloadCatalog(
  token: string,
  companyId: string,
  onProgress?: (progress: CatalogProgress) => void
): Promise<number> {
  const run = { companyId }
  current = run
  wantedCompanyId = companyId
  try {
    const products = await downloadAllPages(token, companyId, onProgress)
    // Trocou de empresa no meio do download: este catálogo é da anterior e não pode cobrir o da atual.
    if (wantedCompanyId === companyId) await replaceProducts(products, companyId)
    return products.length
  } finally {
    if (current === run) current = null
  }
}

async function downloadAllPages(
  token: string,
  companyId: string,
  onProgress?: (progress: CatalogProgress) => void
): Promise<LocalProduct[]> {
  const products: LocalProduct[] = []
  let currentPage = 1
  let lastPage = 1

  do {
    const res = await fetchProducts(token, companyId, { page: currentPage, limit: PAGE_SIZE })
    const items = res.data || []
    lastPage = res.meta?.last_page ?? 1
    products.push(
      ...items.map((product) => ({
        id: product.id,
        code: product.internal_code ?? product.code,
        barcode: product.barcode,
        name: product.name,
        sale_value: product.sale_value,
        unit: product.unit,
        ask_name: product.ask_name,
        role: product.role,
      }))
    )
    onProgress?.({
      page: currentPage,
      totalPages: lastPage,
      downloaded: products.length,
      total: res.meta?.total ?? products.length,
    })
    currentPage += 1
  } while (currentPage <= lastPage)

  return products
}
