/**
 * Símbolo provisório "PH" nas cores da marca (preto, branco e vermelho).
 * Quando o arquivo oficial do logotipo (SVG) estiver no projeto, é só trocar este componente e os arquivos de `public/`.
 */
export function BrandMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} role="img" aria-label="PH Finance">
      <rect width="64" height="64" rx="15" fill="#0B0B0D" />
      <text x="13" y="43" fontFamily="Inter, Arial, Helvetica, sans-serif" fontWeight="800" fontSize="34" fill="#FFFFFF">P</text>
      <text x="31" y="43" fontFamily="Inter, Arial, Helvetica, sans-serif" fontWeight="800" fontSize="34" fill="#E32636">H</text>
      <rect x="15" y="49" width="34" height="3" rx="1.5" fill="#E32636" opacity=".9" />
    </svg>
  );
}
