export const money = (value: string | number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value))

/** Datas sem hora (AAAA-MM-DD) são formatadas como texto, sem conversão de fuso. */
export const date = (value: string | null | undefined) => (value ? value.split('-').reverse().join('/') : '—')

export const monthLabel = (value: string) => `${value.slice(5)}/${value.slice(2, 4)}`

/** Aceita "1.500,50", "1500,50", "1500.50" e "R$ 1.500". Devolve null se não for um valor. */
export function parseAmount(input: string): string | null {
  let text = input.replace(/R\$|\s/g, '')
  if (text.includes(',')) text = text.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(text)) text = text.replace(/\./g, '')
  return /^\d+(\.\d{1,2})?$/.test(text) ? text : null
}

export function formatDocument(value: string | null) {
  if (!value) return '—'
  if (value.length === 11) return value.replace(/(.{3})(.{3})(.{3})(.{2})/, '$1.$2.$3-$4')
  return value.replace(/(.{2})(.{3})(.{3})(.{4})(.{2})/, '$1.$2.$3/$4-$5')
}
