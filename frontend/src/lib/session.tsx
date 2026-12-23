import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext } from 'react'
import { api } from './api'
import type { Me } from './types'

export const useMeQuery = () =>
  useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/me'), retry: false, staleTime: 60_000 })

export const SessionContext = createContext<Me | null>(null)

export function useSession() {
  const me = useContext(SessionContext)
  if (!me) throw new Error('useSession fora de uma área autenticada')
  return { ...me, can: (permission: string) => me.permissions.includes(permission) }
}

/** Descarta todo o cache: ao entrar, sair ou trocar de organização nada pode vazar. */
export function useResetSession() {
  const client = useQueryClient()
  return () => client.resetQueries()
}

export const formatDateTime = (value: string | null, timeZone = 'America/Sao_Paulo') =>
  value
    ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone, hourCycle: 'h23' }).format(new Date(value))
    : '—'
