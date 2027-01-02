import { openDB, type IDBPDatabase } from 'idb'
import type { FoodTable } from './foodTypes'

export interface LocalProduct {
  id: string
  code?: number | string
  barcode?: string | null
  name: string
  sale_value?: number | null
  unit?: string | null
  [key: string]: unknown
}

const DB_NAME = 'controledois_web_pdv'
const DB_VERSION = 1

let dbPromise: Promise<IDBPDatabase> | null = null

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('products')) {
          const productStore = db.createObjectStore('products', { keyPath: 'id' })
          productStore.createIndex('name', 'name', { unique: false })
        }
        if (!db.objectStoreNames.contains('food_tables')) {
          const tableStore = db.createObjectStore('food_tables', { keyPath: 'id' })
          tableStore.createIndex('number', 'number', { unique: false })
          tableStore.createIndex('status', 'status', { unique: false })
          tableStore.createIndex('synchronized', 'synchronized', { unique: false })
          tableStore.createIndex('updatedAt', 'updatedAt', { unique: false })
        }
      },
    })
  }
  return dbPromise
}

export async function clearProducts(): Promise<void> {
  const db = await getDb()
  await db.transaction('products', 'readwrite').objectStore('products').clear()
}

export async function batchInsertProducts(products: LocalProduct[], batchSize = 100): Promise<void> {
  const db = await getDb()
  for (let i = 0; i < products.length; i += batchSize) {
    const batch = products.slice(i, i + batchSize)
    const tx = db.transaction('products', 'readwrite')
    const store = tx.objectStore('products')
    await Promise.all(batch.map((product) => store.put(product).catch(() => undefined)))
    await tx.done
  }
}

// De qual empresa é o catálogo salvo neste aparelho (a base de produtos é uma só para todas).
const CATALOG_COMPANY_KEY = 'c2_pdv_catalog_company'

// Aparelho atualizado de uma versão sem essa marca: aceita o catálogo, que é baixado de novo ao abrir.
function catalogBelongsTo(companyId: string): boolean {
  const owner = localStorage.getItem(CATALOG_COMPANY_KEY)
  return !owner || owner === companyId
}

// Troca o catálogo inteiro numa transação só: a busca do caixa nunca vê a base vazia no meio da
// atualização, e o que foi excluído no servidor some daqui.
export async function replaceProducts(products: LocalProduct[], companyId: string): Promise<void> {
  const db = await getDb()
  const tx = db.transaction('products', 'readwrite')
  const store = tx.objectStore('products')
  const keep = new Set(products.map((product) => product.id))
  const existing = (await store.getAllKeys()) as string[]
  await Promise.all([
    ...existing.filter((id) => !keep.has(id)).map((id) => store.delete(id)),
    ...products.map((product) => store.put(product)),
  ])
  await tx.done
  localStorage.setItem(CATALOG_COMPANY_KEY, companyId)
}

// Produtos desta empresa no aparelho: catálogo de outra empresa não conta, para não vender item e preço dela.
export async function countProducts(companyId: string): Promise<number> {
  if (!catalogBelongsTo(companyId)) return 0
  const db = await getDb()
  return db.transaction('products').objectStore('products').count()
}

// Catálogo salvo antes de a sincronização guardar o tipo (produto/serviço): precisa baixar de novo.
export async function catalogLacksRole(): Promise<boolean> {
  const db = await getDb()
  const cursor = await db.transaction('products').objectStore('products').openCursor()
  if (!cursor) return false
  return (cursor.value as LocalProduct).role === undefined
}

// Mesmo algoritmo do Angular (IndexedDbService.filterProductBy): código
// exato primeiro, depois barcode exato, senão nome por substring (pode
// retornar vários — quem chama decide o que fazer com isso).
export async function filterProductBy(searchText: string): Promise<LocalProduct[]> {
  const db = await getDb()
  const all = (await db.transaction('products').objectStore('products').getAll()) as LocalProduct[]

  const byCode = all.find((p) => String(p.code ?? '') === searchText)
  if (byCode) return [byCode]

  const byBarcode = all.find((p) => (p.barcode ?? '').toLowerCase() === searchText.toLowerCase())
  if (byBarcode) return [byBarcode]

  return all.filter((p) => (p.name ?? '').toLowerCase().includes(searchText.toLowerCase()))
}

// Produto do código impresso na etiqueta da balança. Vale o código curto cadastrado como código de barras
// (ex.: 300 ou 000300); na falta dele, o código do produto — só quando for único, pois cadastros em lote repetem código.
export async function findProductByCode(code: number): Promise<LocalProduct | null> {
  const db = await getDb()
  const all = (await db.transaction('products').objectStore('products').getAll()) as LocalProduct[]
  const byBarcode = all.find((p) => {
    const barcode = String(p.barcode ?? '').trim()
    return /^\d{1,9}$/.test(barcode) && Number(barcode) === code
  })
  if (byBarcode) return byBarcode
  const byCode = all.filter((p) => Number(p.code) === code)
  return byCode.length === 1 ? byCode[0] : null
}

export async function getAllTables(): Promise<FoodTable[]> {
  const db = await getDb()
  return db.transaction('food_tables').objectStore('food_tables').getAll()
}

export async function putTable(table: FoodTable): Promise<void> {
  const db = await getDb()
  await db.transaction('food_tables', 'readwrite').objectStore('food_tables').put(table)
}

export async function deleteTable(id: string): Promise<void> {
  const db = await getDb()
  await db.transaction('food_tables', 'readwrite').objectStore('food_tables').delete(id)
}
