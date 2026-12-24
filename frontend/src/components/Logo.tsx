import dark from '../assets/logo-dark.png'
import light from '../assets/logo.png'

/** Foguete da PH Growth. `onDark`: fundo sempre escuro; sem ele, acompanha o tema. */
export default function Logo({ onDark, className = 'h-11' }: { onDark?: boolean; className?: string }) {
  if (onDark) return <img src={dark} alt="" className={`w-auto ${className}`} />
  return (
    <>
      <img src={light} alt="" className={`w-auto dark:hidden ${className}`} />
      <img src={dark} alt="" className={`hidden w-auto dark:block ${className}`} />
    </>
  )
}

export const Wordmark = () => <><span className="text-[#e3040c]">PH</span> GROWTH</>
