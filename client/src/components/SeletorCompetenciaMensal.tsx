import { ChevronLeft, ChevronRight, Calendar } from "lucide-react";
import { useCompetenciaMensal } from "../context/CompetenciaMensalContext";

type Props = {
  recolhida: boolean;
};

const competenciaCurta = (competencia: string) => {
  const [ano, mes] = competencia.split("-").map(Number);
  const doisDigitos = String(mes || 1).padStart(2, "0");
  return `${doisDigitos}/${ano}`;
};

export function SeletorCompetenciaMensal({ recolhida }: Props) {
  const { competenciaMensal, definirCompetenciaMensal, avancarCompetenciaMensal } = useCompetenciaMensal();

  if (recolhida) {
    return (
      <div className="w-full flex justify-center">
        <label
          className="relative w-10 h-10 rounded-md border border-sidebar-border flex items-center justify-center text-sidebar-muted hover:text-sidebar-accent-foreground hover:bg-sidebar-accent transition-smooth focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background cursor-pointer"
          title={`Competência ativa: ${competenciaCurta(competenciaMensal)}`}
        >
          <span className="sr-only">Competência mensal ativa</span>
          <Calendar className="w-4 h-4" aria-hidden="true" />
          <input
            type="month"
            value={competenciaMensal}
            onChange={(e) => definirCompetenciaMensal(e.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            aria-label="Competência mensal ativa"
          />
        </label>
      </div>
    );
  }

  return (
    <div className="w-full px-3 py-2.5 rounded-md bg-sidebar-accent/50 border border-sidebar-border">
      <div className="flex items-center gap-2">
        <Calendar className="w-4 h-4 text-sidebar-muted" aria-hidden="true" />
        <span className="text-xs font-medium text-sidebar-muted">Competência</span>
      </div>
      <div className="mt-1.5 flex items-center gap-1.5 w-full min-w-0">
        <button
          type="button"
          className="w-8 h-8 shrink-0 rounded-md text-sidebar-muted hover:text-sidebar-accent-foreground hover:bg-sidebar-accent transition-smooth focus-ring"
          onClick={() => avancarCompetenciaMensal(-1)}
          aria-label="Competência anterior"
        >
          <ChevronLeft className="w-4 h-4 mx-auto" />
        </button>
        <label className="relative flex-1 min-w-0">
          <span className="sr-only">Competência mensal ativa</span>
          <div className="h-8.5 w-full px-2 rounded-md bg-sidebar-primary-foreground text-[13px] font-semibold focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background tabular-nums flex items-center justify-center text-foreground">
            {competenciaCurta(competenciaMensal)}
          </div>
          <input
            type="month"
            value={competenciaMensal}
            onChange={(e) => definirCompetenciaMensal(e.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            aria-label="Competência mensal ativa"
          />
        </label>
        <button
          type="button"
          className="w-8 h-8 shrink-0 rounded-md text-sidebar-muted hover:text-sidebar-accent-foreground hover:bg-sidebar-accent transition-smooth focus-ring"
          onClick={() => avancarCompetenciaMensal(1)}
          aria-label="Próxima competência"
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
    <div role="group" className="flex items-center shrink-0" aria-label="Competência mensal">
      <button
        type="button"
        className="w-9 h-9 rounded-md hover:bg-secondary text-muted-foreground transition-smooth focus-ring"
        onClick={() => avancarCompetenciaMensal(-1)}
        aria-label="Competência anterior"
      >
        <ChevronLeft className="w-4 h-4 mx-auto" />
      </button>
      <label className="relative rounded-md focus-within:ring-2 focus-within:ring-ring">
        <span className="sr-only">Competência mensal ativa</span>
        <span className="h-9 px-1.5 flex items-center text-sm font-medium tabular-nums text-foreground" aria-hidden="true">
          {competenciaCurta(competenciaMensal)}
        </span>
        <input
          type="month"
          value={competenciaMensal}
          onChange={(e) => definirCompetenciaMensal(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          aria-label="Competência mensal ativa"
        />
      </label>
      <button
        type="button"
        className="w-9 h-9 rounded-md hover:bg-secondary text-muted-foreground transition-smooth focus-ring"
        onClick={() => avancarCompetenciaMensal(1)}
        aria-label="Próxima competência"
      >
        <ChevronRight className="w-4 h-4 mx-auto" />
      </button>
    </div>
  );
}
