import { ChevronLeft, ChevronRight, Calendar } from "lucide-react";
import { useCompetenciaMensal } from "../context/CompetenciaMensalContext";

type Props = {
  recolhida: boolean;
};

const MESES_ABREVIADOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

// "2026-12" -> "dez/2026": o mês escrito é mais fácil de ler do que "12/2026".
const nomeDoMes = (competencia: string) => {
  const [ano, mes] = competencia.split("-").map(Number);
  return `${MESES_ABREVIADOS[(mes || 1) - 1]}/${ano}`;
};

export function SeletorCompetenciaMensal({ recolhida }: Props) {
  const { competenciaMensal, definirCompetenciaMensal, avancarCompetenciaMensal } = useCompetenciaMensal();

  if (recolhida) {
    return (
      <div className="w-full flex justify-center">
        <label
          className="relative w-10 h-10 rounded-md border border-sidebar-border flex items-center justify-center text-sidebar-muted hover:text-sidebar-accent-foreground hover:bg-sidebar-accent transition-smooth focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background cursor-pointer"
          title={`Mês: ${nomeDoMes(competenciaMensal)}`}
        >
          <span className="sr-only">Mês ativo</span>
          <Calendar className="w-4 h-4" aria-hidden="true" />
          <input
            type="month"
            value={competenciaMensal}
            onChange={(e) => definirCompetenciaMensal(e.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            aria-label="Mês ativo"
          />
        </label>
      </div>
    );
  }

  return (
    <div className="w-full px-3 py-2.5 rounded-md bg-sidebar-accent/50 border border-sidebar-border">
      <div className="flex items-center gap-2">
        <Calendar className="w-4 h-4 text-sidebar-muted" aria-hidden="true" />
        <span className="text-xs font-medium text-sidebar-muted">Mês</span>
      </div>
      <div className="mt-1.5 flex items-center gap-1.5 w-full min-w-0">
        <button
          type="button"
          className="w-9 h-9 shrink-0 rounded-md text-sidebar-muted hover:text-sidebar-accent-foreground hover:bg-sidebar-accent transition-smooth focus-ring"
          onClick={() => avancarCompetenciaMensal(-1)}
          aria-label="Mês anterior"
        >
          <ChevronLeft className="w-4 h-4 mx-auto" />
        </button>
        <label className="relative flex-1 min-w-0">
          <span className="sr-only">Mês ativo</span>
          <div className="h-9 w-full px-2 rounded-md bg-sidebar-primary-foreground text-sm font-semibold focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background tabular-nums flex items-center justify-center text-foreground">
            {nomeDoMes(competenciaMensal)}
          </div>
          <input
            type="month"
            value={competenciaMensal}
            onChange={(e) => definirCompetenciaMensal(e.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            aria-label="Mês ativo"
          />
        </label>
        <button
          type="button"
          className="w-9 h-9 shrink-0 rounded-md text-sidebar-muted hover:text-sidebar-accent-foreground hover:bg-sidebar-accent transition-smooth focus-ring"
          onClick={() => avancarCompetenciaMensal(1)}
          aria-label="Próximo mês"
        >
          <ChevronRight className="w-4 h-4 mx-auto" />
        </button>
      </div>
    </div>
  );
}

/**
 * Versão compacta para a barra do topo no celular (DEV-448): no celular a sidebar
 * fica na gaveta, então o mês ativo precisa aparecer na tela que ele controla.
 */
export function SeletorCompetenciaCompacto() {
  const { competenciaMensal, definirCompetenciaMensal, avancarCompetenciaMensal } = useCompetenciaMensal();

  return (
    <div role="group" className="flex items-center shrink-0" aria-label="Mês">
      <button
        type="button"
        className="w-9 h-9 rounded-md hover:bg-secondary text-muted-foreground transition-smooth focus-ring"
        onClick={() => avancarCompetenciaMensal(-1)}
        aria-label="Mês anterior"
      >
        <ChevronLeft className="w-4 h-4 mx-auto" />
      </button>
      <label className="relative rounded-md focus-within:ring-2 focus-within:ring-ring">
        <span className="sr-only">Mês ativo</span>
        <span className="h-9 px-1.5 flex items-center text-sm font-medium text-foreground" aria-hidden="true">
          {nomeDoMes(competenciaMensal)}
        </span>
        <input
          type="month"
          value={competenciaMensal}
          onChange={(e) => definirCompetenciaMensal(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          aria-label="Mês ativo"
        />
      </label>
      <button
        type="button"
        className="w-9 h-9 rounded-md hover:bg-secondary text-muted-foreground transition-smooth focus-ring"
        onClick={() => avancarCompetenciaMensal(1)}
        aria-label="Próximo mês"
      >
        <ChevronRight className="w-4 h-4 mx-auto" />
      </button>
    </div>
  );
}
