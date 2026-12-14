import type { ReactNode } from "react";
import { Stacky } from "./Stacky";

type Props = {
  titulo: string;
  /** Frase curta e acolhedora: o que falta e o que fazer agora. */
  texto?: string;
  humor?: "feliz" | "neutro" | "comemorando" | "pensando";
  /** Botão ou link do próximo passo. */
  acao?: ReactNode;
  /** `compacto` cabe dentro de um cartão pequeno (lista, bloco do Dashboard). */
  compacto?: boolean;
};

/** Estado vazio com o Stacky: diz o que está faltando e oferece o próximo passo, sem culpar. */
export function EstadoVazio({ titulo, texto, humor = "feliz", acao, compacto = false }: Props) {
  return (
    <div className={["flex flex-col items-center text-center", compacto ? "gap-2 py-4" : "gap-3 py-10 px-4"].join(" ")}>
      <Stacky humor={humor} className={compacto ? "w-12 h-16" : "w-20 h-28"} />
      <p className="font-display text-base font-semibold">{titulo}</p>
      {texto ? <p className="text-sm text-muted-foreground max-w-[34ch]">{texto}</p> : null}
      {acao ? <div className="mt-1">{acao}</div> : null}
    </div>
  );
}
