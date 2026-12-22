/**
 * Logotipo oficial PH Finance (vetores do arquivo da marca). O "P" e o nome seguem a cor do texto
 * (preto no tema claro, branco no escuro e na barra lateral); o "H" com as barras é sempre vermelho #E32636.
 */
const P = "M188 179H352C403 179 445 215 445 260C445 306 406 324 359 340C312 356 277 376 247 404V477H188ZM252 240H348C365 240 375 250 375 264C375 280 363 288 341 295C309 305 278 316 252 330Z";
const H = "M264 413H299V477H264ZM316 381H352V477H316ZM370 353L405 339H463V236H522V477H463V393H406V477H370Z";

/** Símbolo (monograma PH), sem o nome. */
export function BrandMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="175 148 360 360" className={className} role="img" aria-label="PH Finance" fill="currentColor">
      <path fillRule="evenodd" d={P} />
      <path fill="#E32636" d={H} />
    </svg>
  );
}

/** Logotipo horizontal: símbolo + "PH FINANCE". A altura define o tamanho. */
export function BrandLogo({ height = 30, className = "" }: { height?: number; className?: string }) {
  return (
    <svg height={height} viewBox="164 155 1448 346" className={className} role="img" aria-label="PH Finance" fill="currentColor" style={{ width: "auto" }}>
      <path fillRule="evenodd" d={P} />
      <path fill="#E32636" d={H} />
      <g><path fillRule="evenodd" d="M573 276H635C673 276 696 295 696 325C696 355 673 373 635 373H618V408H573ZM618 311V341H634C645 341 652 335 652 326C652 316 645 311 634 311Z" /><path d="M703 276H749V321H791V276H837V408H791V361H749V408H703Z" /><path d="M886 282H968V298H903V336H961V352H903V401H886Z" /><path d="M984 282H1001V401H984Z" /><path d="M1025 282H1041L1108 371V282H1125V401H1109L1042 312V401H1025Z" /><path fillRule="evenodd" d="M1136 401L1189 282H1205L1258 401H1240L1227 371H1167L1154 401ZM1174 355H1220L1197 303Z" /><path d="M1265 282H1281L1348 371V282H1365V401H1349L1282 312V401H1265Z" /><path d="M1488 302L1476 314C1464 302 1451 296 1435 296C1407 296 1388 316 1388 342S1407 387 1435 387C1451 387 1466 381 1476 369L1489 381C1475 396 1455 404 1435 404C1397 404 1370 378 1370 342C1370 305 1397 280 1435 280C1456 280 1474 288 1488 302Z" /><path d="M1504 282H1586V298H1521V333H1577V349H1521V385H1586V401H1504Z" /></g>
    </svg>
  );
}
