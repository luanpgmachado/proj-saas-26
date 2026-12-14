import type { ComponentType } from "react";

type TipoVariacao = "positiva" | "negativa" | "neutra";

/** Cor do marcador ao lado do rótulo; o valor fica sempre na cor do texto. */
type Tom = "entrada" | "saida" | "pago" | "pendente" | "neutro";

type Props = {
  titulo: string;
  valor: string;
  variacao?: string;
  tipoVariacao?: TipoVariacao;
  tom?: Tom;
  /** Mantido por compatibilidade; o cartão não desenha mais ícone (brand LifeStack). */
  Icone?: ComponentType<{ className?: string }>;
  classIcone?: string;
};

const corDoMarcador: Record<Tom, string> = {
  entrada: "bg-success",
  saida: "bg-destructive",
  pago: "bg-brand-luminoso",
  pendente: "bg-destaque",
  neutro: "bg-muted-foreground",
};

export function CartaoMetrica({ titulo, valor, variacao, tipoVariacao = "neutra", tom = "neutro" }: Props) {
  const corVariacao =
    tipoVariacao === "positiva"
      ? "text-success"
      : tipoVariacao === "negativa"
      ? "text-destructive"
      : "text-muted-foreground";

  return (
    <div className="surface-card p-5">
      <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
        <span className={["w-2 h-2 rounded-sm shrink-0", corDoMarcador[tom]].join(" ")} aria-hidden="true" />
        {titulo}
      </p>
      <p className="font-display text-2xl font-semibold mt-2 tabular-nums tracking-tight [overflow-wrap:anywhere]">{valor}</p>
      {variacao ? <p className={["text-xs mt-1", corVariacao].join(" ")}>{variacao}</p> : null}
    </div>
  );
}
