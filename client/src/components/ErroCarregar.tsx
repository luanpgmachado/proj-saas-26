type Props = {
  /** O que não carregou, em palavras do dia a dia. Ex.: "os lançamentos do mês". */
  oQue: string;
  aoTentarDeNovo: () => void;
};

/** Falha de carregamento visível (em vez de mostrar R$ 0,00 como se fosse dado). */
export function ErroCarregar({ oQue, aoTentarDeNovo }: Props) {
  return (
    <div role="alert" className="surface-card-sm border-destructive/40 p-4 mb-4 flex flex-wrap items-center gap-3">
      <p className="text-sm text-destructive flex-1 min-w-[12rem]">
        Não consegui carregar {oQue}. Os valores abaixo podem estar desatualizados.
      </p>
      <button type="button" className="btn btn-secundario btn-sm" onClick={aoTentarDeNovo}>
        Tentar de novo
      </button>
    </div>
  );
}
