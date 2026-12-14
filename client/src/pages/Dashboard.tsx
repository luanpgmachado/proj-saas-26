import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { corDaCategoria } from "../lib/cores";
import { formatarDiaMes, hojeISO } from "../lib/formato";
import { CabecalhoConteudo } from "../components/CabecalhoConteudo";
import { CartaoMetrica } from "../components/CartaoMetrica";
import { EstadoVazio } from "../components/EstadoVazio";
import { ErroCarregar } from "../components/ErroCarregar";
import ModalLancamento, { type DadosLancamento } from "../components/ModalLancamento";
import { useCompetenciaMensal } from "../context/CompetenciaMensalContext";
import { useAuth } from "../context/AuthContext";
import { useAviso } from "../context/AvisoContext";

const formatarMoeda = (centavos: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(centavos / 100);

const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

// "2026-12" -> "Dezembro de 2026" (subtítulo da tela: deixa claro qual mês está na tela).
const formatarMesPorExtenso = (competencia: string) => {
  const [ano, mes] = competencia.split("-").map(Number);
  if (!ano || !mes) return "";
  const texto = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(new Date(ano, mes - 1, 1));
  return texto.charAt(0).toUpperCase() + texto.slice(1);
};

// "2026-12" -> "dezembro" (frases corridas, em caixa baixa).
const nomeDoMes = (competencia: string) => formatarMesPorExtenso(competencia).split(" de ")[0].toLowerCase();

const diasEntre = (deISO: string, ateISO: string) => {
  const [a1, m1, d1] = deISO.slice(0, 10).split("-").map(Number);
  const [a2, m2, d2] = ateISO.slice(0, 10).split("-").map(Number);
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86_400_000);
};

// Sem culpa: diz quanto falta ou quanto passou, no tom de quem avisa.
const textoPrazo = (dataISO: string, hoje: string) => {
  const dias = diasEntre(hoje, dataISO);
  if (dias === 0) return "vence hoje";
  if (dias === 1) return "vence amanhã";
  if (dias > 1) return `vence em ${dias} dias`;
  return dias === -1 ? "venceu ontem" : `venceu há ${-dias} dias`;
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

const RESUMO_ZERADO: ResumoMes = { entriesCents: 0, exitsCents: 0, paidExitsCents: 0, balanceCents: 0, realBalanceCents: 0 };

export default function Dashboard() {
  const { competenciaMensal } = useCompetenciaMensal();
  const { pode } = useAuth();
  const { avisar } = useAviso();
  const [summary, setSummary] = useState<ResumoMes>(RESUMO_ZERADO);
  const [categorySpend, setCategorySpend] = useState<GastoCategoria[]>([]);
  const [transacoesSaida, setTransacoesSaida] = useState<Transacao[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  // Enquanto carrega ou se falhar, a tela não mostra R$ 0,00 como se fosse o valor real.
  const [carregando, setCarregando] = useState(true);
  const [falhou, setFalhou] = useState(false);
  const [pagandoId, setPagandoId] = useState<number | null>(null);

  const [modalAberto, setModalAberto] = useState(false);
  const [transacaoEditando, setTransacaoEditando] = useState<any | null>(null);

  useEffect(() => {
    api.getCategories().then(setCategorias).catch(() => setCategorias([]));
  }, []);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setFalhou(false);
    try {
      const [novoResumo, novosGastos, novasSaidas] = await Promise.all([
        api.getMonthSummary(competenciaMensal),
        api.getCategorySpend(competenciaMensal),
        api.getTransactions({ month: competenciaMensal, type: "exit" }),
      ]);
      setSummary(novoResumo);
      setCategorySpend(novosGastos);
      setTransacoesSaida(novasSaidas);
    } catch {
      setFalhou(true);
    } finally {
      setCarregando(false);
    }
  }, [competenciaMensal]);

  useEffect(() => {
    carregar();
  }, [carregar]);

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

  // Distribuição por categoria em barras ordenadas: o valor fica ao lado do nome, sem decodificar cores.
  const gastosPorCategoria = useMemo(() => {
    const itens = categorySpend.filter((c) => c.spentCents > 0).sort((a, b) => b.spentCents - a.spentCents);
    const total = itens.reduce((acc, c) => acc + c.spentCents, 0);
    return itens.map((c) => ({ ...c, cor: corDaCategoria(c.categoryId), parte: total ? c.spentCents / total : 0 }));
  }, [categorySpend]);

  const abrirModalNovo = () => {
    setTransacaoEditando(null);
    setModalAberto(true);
  };

  const fecharModal = () => {
    setModalAberto(false);
    setTransacaoEditando(null);
  };

  const aoSalvarLancamento = async (dados: DadosLancamento) => {
    if (transacaoEditando) {
      await api.updateTransaction(transacaoEditando.id, dados);
    } else {
      await api.createTransaction(dados);
    }
    await carregar();
  };

  const marcarComoPago = async (t: Transacao) => {
    setPagandoId(t.id);
    try {
      await api.updateTransaction(t.id, { isPaid: true, paidAt: hoje });
      await carregar();
      avisar(`"${t.description}" marcado como pago.`);
    } catch (err) {
      avisar(err instanceof Error ? err.message : "Não consegui marcar como pago. Tente de novo.", "erro");
    } finally {
      setPagandoId(null);
    }
  };

  const faltaPagarCents = Math.max(summary.exitsCents - summary.paidExitsCents, 0);
  const sobraCents = summary.entriesCents - summary.exitsCents;
  const partePaga = summary.exitsCents > 0 ? Math.min(summary.paidExitsCents / summary.exitsCents, 1) : 0;
  const mesVazio = !carregando && !falhou && summary.entriesCents === 0 && summary.exitsCents === 0;
  const tudoPago = !carregando && !falhou && summary.exitsCents > 0 && faltaPagarCents === 0;
  const podeEditarLancamentos = pode("transactions.write");
  const botaoNovo = podeEditarLancamentos ? (
    <button type="button" className="btn btn-primario" onClick={abrirModalNovo}>
      + Novo lançamento
    </button>
  ) : null;

  return (
    <div>
      <CabecalhoConteudo titulo="Visão do mês" subtitulo={formatarMesPorExtenso(competenciaMensal)} acaoDireita={botaoNovo} />

      {falhou ? <ErroCarregar oQue="o resumo do mês" aoTentarDeNovo={carregar} /> : null}

      {mesVazio ? (
        <div className="surface-card mb-8">
          <EstadoVazio
            humor="feliz"
            titulo={`Ainda não há nada em ${nomeDoMes(competenciaMensal)}`}
            texto="Lance o que entrou e o que vai sair neste mês e eu mostro quanto falta pagar."
            acao={botaoNovo}
          />
        </div>
      ) : (
        <>
          {/* Resposta principal da tela: quanto falta para fechar o mês. */}
          <section aria-labelledby="falta-pagar" className="rounded-lg bg-brand text-primary-foreground p-6 mb-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p id="falta-pagar" className="text-sm font-medium text-sidebar-muted">
                  Falta pagar em {nomeDoMes(competenciaMensal)}
                </p>
                <p className="font-display text-4xl font-semibold tabular-nums tracking-tight mt-1 [overflow-wrap:anywhere]">
                  {carregando ? "…" : falhou ? "—" : formatarMoeda(faltaPagarCents)}
                </p>
              </div>
              {tudoPago ? (
                <p className="text-sm font-medium sm:text-right">Tudo pago neste mês. Respira e comemora.</p>
              ) : !carregando && !falhou ? (
                <p className="text-sm text-sidebar-foreground sm:text-right">
                  Você já pagou {formatarMoeda(summary.paidExitsCents)} de {formatarMoeda(summary.exitsCents)}.
                </p>
              ) : null}
            </div>
            <div
              className="mt-4 h-2 rounded-full bg-brand-2 overflow-hidden"
              role="progressbar"
              aria-label="Parte das saídas do mês já paga"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(partePaga * 100)}
            >
              <div className="h-full rounded-full bg-destaque" style={{ width: `${partePaga * 100}%` }} />
            </div>
          </section>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
            <CartaoMetrica
              titulo="Entrou"
              valor={carregando || falhou ? "—" : formatarMoeda(summary.entriesCents)}
              variacao="Tudo o que você recebeu no mês"
              tom="entrada"
            />
            <CartaoMetrica
              titulo="Saiu ou vai sair"
              valor={carregando || falhou ? "—" : formatarMoeda(summary.exitsCents)}
              variacao="Total de contas do mês"
              tom="saida"
            />
            <CartaoMetrica
              titulo={sobraCents >= 0 ? "Sobra no mês" : "Faltam para cobrir as contas"}
              valor={carregando || falhou ? "—" : formatarMoeda(Math.abs(sobraCents))}
              variacao={sobraCents >= 0 ? "Entradas menos saídas" : "Saídas maiores que as entradas"}
              tipoVariacao={sobraCents >= 0 ? "positiva" : "negativa"}
              tom="neutro"
            />
          </div>
        </>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="lg:col-span-2 surface-card p-6">
          <h2 className="text-base font-semibold mb-4">Para onde o dinheiro foi</h2>
          {gastosPorCategoria.length === 0 ? (
            <EstadoVazio compacto humor="pensando" titulo="Sem gastos por categoria" texto="Quando houver saídas no mês, elas aparecem aqui." />
          ) : (
            <ul className="space-y-3">
              {gastosPorCategoria.map((cat) => (
                <li key={cat.categoryId}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate">{cat.categoryName}</span>
                    <span className="tabular-nums font-medium shrink-0">{formatarMoeda(cat.spentCents)}</span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-muted overflow-hidden" aria-hidden="true">
                    <div className="h-full rounded-full" style={{ width: `${Math.max(cat.parte * 100, 2)}%`, background: cat.cor }} />
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">{Math.round(cat.parte * 100)}% das saídas</p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="lg:col-span-3 surface-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold">Próximas contas a pagar</h2>
            <span className="text-xs text-muted-foreground">
              {pendentes.length === 1 ? "1 pendente" : `${pendentes.length} pendentes`}
              {pendentes.length > proximosVencimentos.length ? ` · mostrando ${proximosVencimentos.length}` : ""}
            </span>
          </div>
          {proximosVencimentos.length === 0 ? (
            tudoPago ? (
              <EstadoVazio compacto humor="comemorando" titulo="Nenhuma conta esperando" texto="Tudo o que saiu neste mês já está pago." />
            ) : (
              <EstadoVazio compacto humor="neutro" titulo="Nenhuma conta pendente" texto="Quando você lançar uma saída, ela aparece aqui até ser paga." />
            )
          ) : (
            <ul>
              {proximosVencimentos.map((t) => {
                const vencido = String(t.date) < hoje;
                return (
                  <li
                    key={t.id}
                    className="flex items-center justify-between gap-3 py-3 border-b border-border last:border-b-0"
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
                        <span className="text-xs mt-0.5">{MESES_CURTOS[Number(String(t.date).slice(5, 7)) - 1] ?? ""}</span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{t.description}</p>
                        <p className={["text-xs truncate", vencido ? "text-destructive" : "text-muted-foreground"].join(" ")}>
                          {(t.categoryId ? mapaCategoriaPorId.get(t.categoryId) : null) ?? "Sem categoria"} · {textoPrazo(t.date, hoje)} ({formatarDiaMes(t.date)})
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-sm font-semibold tabular-nums">{formatarMoeda(t.amountCents)}</span>
                      {podeEditarLancamentos ? (
                        <button
                          type="button"
                          className="btn btn-secundario btn-sm"
                          disabled={pagandoId === t.id}
                          onClick={() => marcarComoPago(t)}
                          aria-label={`Marcar ${t.description} como pago`}
                        >
                          {pagandoId === t.id ? "Salvando..." : "Paguei"}
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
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
