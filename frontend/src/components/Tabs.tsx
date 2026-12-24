export default function Tabs<T extends string>({ tabs, value, onChange }: { tabs: readonly T[]; value: T; onChange: (tab: T) => void }) {
  return (
    <div role="tablist" className="mb-4 flex flex-wrap gap-1 border-b border-line sm:flex-nowrap sm:overflow-x-auto">
      {tabs.map((name) => (
        <button key={name} type="button" role="tab" aria-selected={value === name} onClick={() => onChange(name)}
          className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${value === name ? 'border-brand text-ink' : 'border-transparent text-muted hover:text-ink'}`}>
          {name}
        </button>
      ))}
    </div>
  )
}
