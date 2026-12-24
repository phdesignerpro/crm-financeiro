import { X, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type FormEvent, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { ApiError } from '../lib/api'

const variants = {
  primary: 'bg-brand text-white hover:bg-brand-hover',
  secondary: 'border border-line bg-surface hover:bg-canvas',
  danger: 'border border-red-500/40 text-red-600 hover:bg-red-500/10 dark:text-red-400',
}

export function Button({ variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]} ${className}`}
    />
  )
}

const control = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink disabled:opacity-60'

export function Field({ label, error, hint, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
      <input id={id} {...props} className={control} aria-invalid={!!error} />
      {hint && !error && <p className="mt-1 text-xs text-muted">{hint}</p>}
      {error && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  )
}

export function Select({ label, children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
      <select id={id} {...props} className={control}>{children}</select>
    </div>
  )
}

export function TextArea({ label, error, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; error?: string }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
      <textarea id={id} rows={3} {...props} className={control} aria-invalid={!!error} />
      {error && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  )
}

export function Pager({ page, last, onChange }: { page: number; last: number; onChange: (page: number) => void }) {
  if (last <= 1) return null
  return (
    <div className="mt-4 flex items-center justify-end gap-2 text-sm">
      <Button variant="secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>Anterior</Button>
      <span className="text-muted">{page} de {last}</span>
      <Button variant="secondary" disabled={page >= last} onClick={() => onChange(page + 1)}>Próxima</Button>
    </div>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="py-6 text-center text-sm text-muted">{children}</p>

export const Card = ({ title, description, children, className = '' }: { title?: string; description?: string; children: ReactNode; className?: string }) => (
  <section className={`min-w-0 rounded-2xl border border-line bg-surface p-5 shadow-sm ${className}`}>
    {title && <h2 className="text-base font-semibold">{title}</h2>}
    {description && <p className="mt-1 text-sm text-muted">{description}</p>}
    <div className={title ? 'mt-4' : ''}>{children}</div>
  </section>
)

/** Cartão de indicador: rótulo, valor grande, apoio e ícone. */
export const Stat = ({ label, value, hint, icon: Icon, tone }: { label: string; value: ReactNode; hint?: ReactNode; icon?: LucideIcon; tone?: 'good' | 'bad' }) => (
  <section className="min-w-0 rounded-2xl border border-line bg-surface p-3.5 shadow-sm sm:p-5">
    <div className="flex items-start justify-between gap-3">
      <p className="text-sm text-muted">{label}</p>
      {Icon && <span className="-mt-1 hidden h-9 w-9 shrink-0 min-[420px]:grid place-items-center rounded-xl bg-brand-soft text-brand-ink"><Icon size={17} /></span>}
    </div>
    <p className="mt-1 break-words text-lg font-bold tracking-tight tabular-nums sm:text-2xl">{value}</p>
    {hint && <p className={`mt-1 text-xs ${tone === 'good' ? 'text-emerald-700 dark:text-emerald-400' : tone === 'bad' ? 'text-red-600 dark:text-red-400' : 'text-muted'}`}>{hint}</p>}
  </section>
)

export const Progress = ({ value }: { value: number }) => (
  <div className="h-1.5 w-full overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-brand" style={{ width: `${value}%` }} /></div>
)

export const PageHeader = ({ title, description, action }: { title: string; description?: string; action?: ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      {description && <p className="mt-1 text-sm text-muted">{description}</p>}
    </div>
    {action}
  </div>
)

export const Badge = ({ tone = 'neutral', children }: { tone?: 'neutral' | 'good' | 'warn' | 'brand'; children: ReactNode }) => {
  const tones = {
    neutral: 'bg-canvas text-muted',
    good: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
    warn: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
    brand: 'bg-brand-soft text-brand-ink',
  }
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>
}

export const Alert = ({ tone = 'error', children }: { tone?: 'error' | 'success' | 'info'; children: ReactNode }) => {
  if (!children) return null
  const tones = {
    error: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300',
    success: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    info: 'border-line bg-canvas text-muted',
  }
  return <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-lg border px-3 py-2 text-sm ${tones[tone]}`}>{children}</div>
}

export const Loading = () => <p className="py-8 text-center text-sm text-muted">Carregando…</p>

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  const pressed = useRef(false)
  const edited = useRef(new Set<HTMLInputElement>())
  const outside = (e: { clientX: number; clientY: number }) => {
    const box = ref.current!.getBoundingClientRect()
    return e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom
  }
  // Clicar fora fecha; com algo digitado, pergunta antes para não perder o trabalho.
  const closeFromOutside = () => {
    const unsaved = [...edited.current].some((field) => field.isConnected && field.value !== '')
    if (!unsaved || window.confirm('Fechar e descartar o que foi digitado?')) onClose()
  }
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onInput={(e) => edited.current.add(e.target as HTMLInputElement)}
      // Só vale se o clique começar e terminar fora (arrastar para selecionar texto não fecha).
      onMouseDown={(e) => { pressed.current = e.target === ref.current && outside(e) }}
      onClick={(e) => { if (pressed.current && e.target === ref.current && outside(e)) closeFromOutside() }}
      className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-5 text-ink backdrop:bg-black/50">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-1 text-muted hover:bg-canvas"><X size={18} /></button>
      </div>
      {children}
    </dialog>
  )
}

/** Envio de formulário com estado de carregamento e erros da API. */
export function useSubmit(action: () => Promise<void>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)

  const submit = async (event?: FormEvent) => {
    event?.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, 'Sem conexão com o servidor.'))
    } finally {
      setBusy(false)
    }
  }

  const field = (name: string) => error?.errors[name]?.[0]
  const message = error && Object.keys(error.errors).length === 0 ? error.message : undefined

  return { submit, busy, error, field, message }
}
