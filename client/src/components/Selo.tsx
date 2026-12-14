import type { ComponentType, ReactNode } from "react";

type Tom = "sucesso" | "alerta" | "perigo" | "neutro";

// `alerta` é o "ainda não" (pendente): neutro com contorno, sem âmbar. Âmbar fica só como acento
// do brand; a cor nunca é a única pista do status (ícone + texto acompanham).
const classes: Record<Tom, string> = {
  sucesso: "bg-accent text-accent-foreground",
  alerta: "border border-border bg-surface text-foreground",
  perigo: "bg-destructive/10 text-destructive",
  neutro: "bg-muted text-muted-foreground",
};

type Props = {
  tom?: Tom;
  /** Ícone opcional antes do texto (decorativo; o texto continua dizendo o status). */
  Icone?: ComponentType<{ className?: string }>;
  children: ReactNode;
};

export function Selo({ tom = "neutro", Icone, children }: Props) {
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-medium ${classes[tom]}`}>
      {Icone ? <span aria-hidden="true" className="inline-flex"><Icone className="w-3 h-3" /></span> : null}
      {children}
    </span>
  );
}
