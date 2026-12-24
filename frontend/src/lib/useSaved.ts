import { useState } from 'react'

/** Estado que continua ao sair da tela e voltar; vale enquanto a aba do navegador estiver aberta. */
export function useSaved<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = sessionStorage.getItem(key)
      return saved === null ? initial : (JSON.parse(saved) as T)
    } catch {
      return initial
    }
  })
  const save = (next: T) => {
    setValue(next)
    try {
      sessionStorage.setItem(key, JSON.stringify(next))
    } catch {
      // sem armazenamento no navegador, vale só enquanto a tela estiver aberta
    }
  }
  return [value, save] as const
}
