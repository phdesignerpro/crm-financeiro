"use client";
import { Printer } from "lucide-react";

export function PrintButton() {
  return <button type="button" className="btn ghost sm no-print" onClick={() => window.print()}><Printer size={15} aria-hidden /> Imprimir / salvar PDF</button>;
}
