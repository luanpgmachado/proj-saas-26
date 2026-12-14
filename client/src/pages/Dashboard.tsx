import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { corDaCategoria } from "../lib/cores";
import { hojeISO } from "../lib/formato";
import { CabecalhoConteudo } from "../components/CabecalhoConteudo";
import { CartaoMetrica } from "../components/CartaoMetrica";
import ModalLancamento, { type DadosLancamento } from "../components/ModalLancamento";
import { useCompetenciaMensal } from "../context/CompetenciaMensalContext";
import { useAuth } from "../context/AuthContext";

const formatarMoeda = (centavos: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(centavos / 100);

const formatarDiaMes = (dataISO: string) => {
  const [ano, mes, dia] = dataISO.split("-");
  return `${dia}/${mes}`;
};

const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

// "2026-12" -> "Dezembro de 2026" (subtítulo da tela: deixa claro qual mês está na tela).
const formatarMesPorExtenso = (competencia: string) => {
  const [ano, mes] = competencia.split("-").map(Number);
  if (!ano || !mes) return "";
  const texto = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(new Date(ano, mes - 1, 1));
  return texto.charAt(0).toUpperCase() + texto.slice(1);
};


type ResumoMes = {
  entriesCents: number;
  exitsCents: number;
  paidExitsCents: number;
  balanceCents: number;
  realBalanceCents: number;
};

type GastoCategoria = {
  categoryId: number;
  categoryName: string;
  spentCents: number;
  budgetCents: number | null;
};

type Transacao = {
  id: number;
  date: string;
  description: string;
  type: "entry" | "exit";
  amountCents: number;
  categoryId: number | null;
  paymentMethodId: number | null;
  isPaid: boolean;
};

type Categoria = { id: number; name: string };

export default function Dashboard() {
  const { competenciaMensal } = useCompetenciaMensal();
  const { pode } = useAuth();
  const [summary, setSummary] = useState<ResumoMes>({
    entriesCents: 0,
    exitsCents: 0,
    paidExitsCents: 0,
    balanceCents: 0,
    realBalanceCents: 0,
  });
  const [categorySpend, setCategorySpend] = useState<GastoCategoria[]>([]);
  const [transacoesSaida, setTransacoesSaida] = useState<Transacao[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);

  const [modalAberto, setModalAberto] = useState(false);
  const [transacaoEditando, setTransacaoEditando] = useState<any | null>(null);

  useEffect(() => {
    api.getCategories().then(setCategorias).catch(() => setCategorias([]));
  }, []);

  useEffect(() => {
    api.getMonthSummary(competenciaMensal).then(setSummary).catch(console.error);
    api.getCategorySpend(competenciaMensal).then(setCategorySpend).catch(console.error);
    api.getTransactions({ month: competenciaMensal, type: "exit" }).then(setTransacoesSaida).catch(console.error);
  }, [competenciaMensal]);

  const mapaCategoriaPorId = useMemo(() => {
    const mapa = new Map<number, string>();
    for (const c of categorias) mapa.set(c.id, c.name);
    return mapa;
  }, [categorias]);

  const pendentes = useMemo(() => {
    return [...transacoesSaida]
      .filter((t) => t.type === "exit" && !t.isPaid)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  }, [transacoesSaida]);

  const proximosVencimentos = useMemo(() => pendentes.slice(0, 5), [pendentes]);
  const hoje = hojeISO();

  const segmentos = useMemo(() => {
    const itens = categorySpend.filter((c) => c.spentCents > 0);
    const total = itens.reduce((acc, c) => acc + c.spentCents, 0);
    if (!total) return { css: "conic-gradient(hsl(var(--muted)) 0 360deg)", itens: [] as any[] };

    let acumulado = 0;
    const partes = itens.map((c) => {
      const proporcao = c.spentCents / total;
      const inicio = acumulado;
      acumulado += proporcao;
      const fim = acumulado;
      return {
        ...c,
        cor: corDaCategoria(c.categoryId),
        inicio,
        fim,
      };
    });

    const stops = partes
      .map((p) => `${p.cor} ${Math.round(p.inicio * 360)}deg ${Math.round(p.fim * 360)}deg`)
      .join(", ");

    return { css: `conic-gradient(${stops})`, itens: partes };
  }, [categorySpend]);

  const abrirModalNovo = () => {
    setTransacaoEditando(null);
    setModalAberto(true);
  };

  const fecharModal = () => {
    setModalAberto(false);
    setTransacaoEditando(null);
  };

  const recarregarDados = async () => {
    const [novoResumo, novosGastos, novasSaidas] = await Promise.all([
      api.getMonthSummary(competenciaMensal),
      api.getCategorySpend(competenciaMensal),
      api.getTransactions({ month: competenciaMensal, type: "exit" }),
    ]);
    setSummary(novoResumo);
    setCategorySpend(novosGastos);
    setTransacoesSaida(novasSaidas);
  };

  const aoSalvarLancamento = async (dados: DadosLancamento) => {
    if (transacaoEditando) {
      await api.updateTransaction(transacaoEditando.id, dados);
    } else {
      await api.createTransaction(dados);
    }
    await recarregarDados();
  };

  const faltaPagarCents = Math.max(summary.exitsCents - summary.paidExitsCents, 0);
  const podeEditarLancamentos = pode("transactions.write");

  return (
    <div>
      <CabecalhoConteudo
        titulo="Dashboard"
        subtitulo={formatarMesPorExtenso(competenciaMensal)}
        acaoDireita={
          podeEditarLancamentos ? (
            <button
              type="button"
              className="btn btn-primario"
              onClick={abrirModalNovo}
            >
              + Novo Lançamento
            </button>
          ) : null
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <CartaoMetrica
          titulo="Entradas"
          valor={formatarMoeda(summary.entriesCents)}
          variacao="Tudo o que entrou no mês"
          tipoVariacao="neutra"
          tom="entrada"
        />
        <CartaoMetrica
          titulo="Saídas"
          valor={formatarMoeda(summary.exitsCents)}
          variacao="Total de despesas do mês"
          tipoVariacao="neutra"
          tom="saida"
        />
        <CartaoMetrica
          titulo="Já Pago"
          valor={formatarMoeda(summary.paidExitsCents)}
          variacao="Despesas do mês já quitadas"
          tipoVariacao="neutra"
          tom="pago"
        />
        <CartaoMetrica
          titulo="Falta Pagar"
          valor={formatarMoeda(faltaPagarCents)}
          variacao="Despesas do mês ainda em aberto"
          tipoVariacao="neutra"
          tom="pendente"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="lg:col-span-2 surface-card p-6">
          <h3 className="text-base font-semibold mb-4">Distribuição por Categoria</h3>
          <div className="h-52 flex items-center justify-center">
            <div className="relative w-44 h-44 rounded-full" style={{ background: segmentos.css }}>
              <div className="absolute inset-7 rounded-full bg-surface" aria-hidden="true" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 mt-2">
            {segmentos.itens.length === 0 ? (
              <p className="text-sm text-muted-foreground col-span-2">Sem gastos por categoria no mês.</p>
            ) : (
              segmentos.itens.map((cat: any) => (
                <div key={cat.categoryId} className="flex items-center gap-2 text-xs">
                  <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: cat.cor }} />
                  <span className="text-muted-foreground truncate">{cat.categoryName}</span>
                  <span className="ml-auto tabular-nums font-medium">{formatarMoeda(cat.spentCents).replace("R$", "R$")}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-3 surface-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold">Próximos Vencimentos</h3>
            <span className="text-xs text-muted-foreground">
              {pendentes.length === 1 ? "1 pendente" : `${pendentes.length} pendentes`}
              {pendentes.length > proximosVencimentos.length ? ` · mostrando ${proximosVencimentos.length}` : ""}
            </span>
          </div>
          <div className="space-y-0">
            {proximosVencimentos.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma pendência no mês selecionado.</p>
            ) : (
              proximosVencimentos.map((t, idx) => {
                const vencido = String(t.date) < hoje;
                return (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-3 py-3 -mx-3 px-3 rounded-md transition-smooth hover:bg-secondary/60 border-b border-border last:border-b-0"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Dia do vencimento em destaque, como numa agenda de papel. */}
                    <div
                      className={[
                        "w-10 h-10 rounded-md flex flex-col items-center justify-center shrink-0 leading-none",
                        vencido ? "bg-destructive/10 text-destructive" : "bg-accent text-accent-foreground",
                      ].join(" ")}
                      aria-hidden="true"
                    >
                      <span className="font-display text-sm font-semibold tabular-nums">{String(t.date).slice(8, 10)}</span>
                      <span className="text-[10px] mt-0.5">{MESES_CURTOS[Number(String(t.date).slice(5, 7)) - 1] ?? ""}</span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{t.description}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {(t.categoryId ? mapaCategoriaPorId.get(t.categoryId) : null) ?? "Sem categoria"} ·{" "}
                        {vencido ? "Venceu" : "Vence"} {formatarDiaMes(t.date)}
                        {vencido ? (
                          <span className="ml-2 inline-flex items-center rounded-md bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
                            Vencido
                          </span>
                        ) : null}
                      </p>
                    </div>
                  </div>
                  <span className="text-sm font-semibold tabular-nums text-destructive">
                    {formatarMoeda(t.amountCents)}
                  </span>
                </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <ModalLancamento
        aberto={modalAberto}
        aoFechar={fecharModal}
        aoSalvar={aoSalvarLancamento}
        transacaoInicial={transacaoEditando}
      />
    </div>
  );
}
