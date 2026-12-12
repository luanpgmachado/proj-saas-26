import type { ReactNode } from "react";

/** Tabela em cartão com rolagem horizontal contida (não vaza para a página). */
export function Tabela({ legenda, children }: { legenda: string; children: ReactNode }) {
  return (
    <div className="surface-card overflow-hidden">
      <div className="overflow-x-auto relative">
        <table className="w-full text-sm">
          <caption className="sr-only">{legenda}</caption>
          {children}
        </table>
      </div>
    </div>
  );
}

type ThProps = {
  children?: ReactNode;
  alinhar?: "left" | "right" | "center";
  className?: string;
  /** Texto acessível quando o cabeçalho é visualmente vazio (coluna de ações). */
  rotuloOculto?: string;
};

export function Th({ children, alinhar = "left", className = "", rotuloOculto }: ThProps) {
  const alinhamento = alinhar === "right" ? "text-right" : alinhar === "center" ? "text-center" : "text-left";
  return (
    <th scope="col" className={`${alinhamento} font-medium px-5 py-3 ${className}`}>
      {children}
      {rotuloOculto ? <span className="sr-only">{rotuloOculto}</span> : null}
    </th>
  );
}
