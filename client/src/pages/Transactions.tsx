import { useMemo, useState, useEffect } from "react";
import { Link } from "wouter";
import { api } from "../lib/api";
import ModalLancamento, { DadosLancamento } from "../components/ModalLancamento";
import ModalConfirmacao from "../components/ModalConfirmacao";
import type { Transacao } from "../model/transacao";
import { alternarPagoOptimista } from "../service/transacoes.service";
import { CabecalhoConteudo } from "../components/CabecalhoConteudo";
import { EstadoVazio } from "../components/EstadoVazio";
import { ErroCarregar } from "../components/ErroCarregar";
import { useCompetenciaMensal } from "../context/CompetenciaMensalContext";
import { useAuth } from "../context/AuthContext";
import { useAviso } from "../context/AvisoContext";
import { Search, Plus, Pencil, Trash2, Check, Clock, AlertCircle } from "lucide-react";
import { formatarData, hojeISO, plural } from "../lib/formato";
import { Selo } from "../components/Selo";
import { Th } from "../components/Tabela";

const formatCurrency = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

// "2026-12" -> "dezembro de 2026"
const mesPorExtenso = (competencia: string) => {
  const [ano, mes] = competencia.split("-").map(Number);
  if (!ano || !mes) return "";
  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(new Date(ano, mes - 1, 1));
};

type Categoria = {
  id: number;
  name: string;
  kind: "income" | "expense";
  monthlyBudgetCents: number | null;
};

type MetodoPagamento = { id: number; name: string };

type ChipStatus = "todos" | "pagos" | "pendentes" | "atrasados";

const FILTROS_VAZIOS = { categoryId: "", methodId: "", type: "" };

export default function Transactions() {
  const { competenciaMensal } = useCompetenciaMensal();
  const { pode } = useAuth();
  const { avisar } = useAviso();
  const podeEditar = pode("transactions.write");
  const [transactions, setTransactions] = useState<Transacao[]>([]);
  const [categories, setCategories] = useState<Categoria[]>([]);
  const [methods, setMethods] = useState<MetodoPagamento[]>([]);
  const [filters, setFilters] = useState(FILTROS_VAZIOS);
  const [carregou, setCarregou] = useState(false);
  const [falhou, setFalhou] = useState(false);

  const [chip, setChip] = useState<ChipStatus>("todos");
  const [busca, setBusca] = useState("");

  const [modalAberto, setModalAberto] = useState(false);
  const [transacaoEditando, setTransacaoEditando] = useState<Transacao | null>(null);
  const [confirmarExclusao, setConfirmarExclusao] = useState<Transacao | null>(null);
  const [excluindo, setExcluindo] = useState(false);

  const [atualizandoPagoPorId, setAtualizandoPagoPorId] = useState<Record<number, boolean>>({});
  const [erroPagoPorId, setErroPagoPorId] = useState<Record<number, string>>({});

  const carregarTransacoes = () => {
    const params: Record<string, string> = { month: competenciaMensal };
    if (filters.categoryId) params.categoryId = filters.categoryId;
    if (filters.methodId) params.methodId = filters.methodId;
    if (filters.type) params.type = filters.type;
    setFalhou(false);
    api
      .getTransactions(params)
      .then((lista) => {
        setTransactions(lista);
        setCarregou(true);
      })
      .catch(() => setFalhou(true));
  };

  useEffect(() => {
    api.getCategories().then(setCategories).catch(() => setCategories([]));
    api.getPaymentMethods().then(setMethods).catch(() => setMethods([]));
  }, []);

  useEffect(() => {
    carregarTransacoes();
  }, [filters, competenciaMensal]);

  const nomeCategoriaPorId = useMemo(() => {
    const mapa = new Map<number, string>();
    for (const c of categories) mapa.set(c.id, c.name);
    return mapa;
  }, [categories]);

  const nomeMetodoPorId = useMemo(() => {
    const mapa = new Map<number, string>();
    for (const m of methods) mapa.set(m.id, m.name);
    return mapa;
  }, [methods]);

  const listaFiltrada = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const hoje = hojeISO();

    const ordenadas = [...transactions].sort(
      (a, b) => String(a.date).localeCompare(String(b.date)) || a.id - b.id,
    );

    return ordenadas.filter((t) => {
      if (termo && !t.description.toLowerCase().includes(termo)) return false;

      if (chip === "pagos") {
        return t.type === "exit" && !!t.isPaid;
      }
      if (chip === "pendentes") {
        return t.type === "exit" && !t.isPaid;
      }
      if (chip === "atrasados") {
        return t.type === "exit" && !t.isPaid && String(t.date) < hoje;
      }
      return true;
    });
  }, [transactions, busca, chip]);

  const resumoTotais = useMemo(() => {
    return listaFiltrada.reduce(
      (acc, t) => {
        if (t.type === "entry") {
          acc.totalGeralCents += t.amountCents;
        } else {
          acc.totalGeralCents -= t.amountCents;
          if (t.isPaid) acc.totalPagoCents += t.amountCents;
        }
        return acc;
      },
      { totalGeralCents: 0, totalPagoCents: 0 },
    );
  }, [listaFiltrada]);

  const abrirNovo = () => {
    setTransacaoEditando(null);
    setModalAberto(true);
  };

  const abrirEditar = (t: Transacao) => {
    setTransacaoEditando(t);
    setModalAberto(true);
  };

  const salvar = async (dados: DadosLancamento) => {
    if (transacaoEditando) {
      await api.updateTransaction(transacaoEditando.id, dados);
    } else {
      await api.createTransaction(dados);
    }
    setModalAberto(false);
    setTransacaoEditando(null);
    carregarTransacoes();
  };

  const excluir = async () => {
    if (!confirmarExclusao) return;
    const alvo = confirmarExclusao;
    setExcluindo(true);
    try {
      await api.deleteTransaction(alvo.id);
      setConfirmarExclusao(null);
      avisar(`"${alvo.description}" excluído.`);
      carregarTransacoes();
    } catch (err) {
      // A confirmação fecha; o erro vai para um aviso visível em vez de ficar só no console.
      setConfirmarExclusao(null);
      avisar(err instanceof Error ? err.message : "Não foi possível excluir. Tente de novo.", "erro");
    } finally {
      setExcluindo(false);
    }
  };

  const aoAlternarPago = async (id: number, marcar: boolean) => {
    setAtualizandoPagoPorId((prev) => ({ ...prev, [id]: true }));
    setErroPagoPorId((prev) => ({ ...prev, [id]: "" }));
    try {
      await alternarPagoOptimista({
        id,
        marcar,
        transacoes: transactions,
        setTransacoes: setTransactions,
        atualizarTransacao: (transacaoId, patch) => api.updateTransaction(transacaoId, patch),
      });
      avisar(marcar ? "Marcado como pago." : "Voltou para pendente.");
    } catch (err: any) {
      const mensagem = err?.message ? String(err.message) : "Não consegui atualizar. Tente de novo.";
      setErroPagoPorId((prev) => ({ ...prev, [id]: mensagem }));
    } finally {
      setAtualizandoPagoPorId((prev) => ({ ...prev, [id]: false }));
    }
  };

  const limparFiltros = () => {
    setFilters(FILTROS_VAZIOS);
    setChip("todos");
    setBusca("");
  };

  const temFiltroAtivo = !!(filters.categoryId || filters.methodId || filters.type || chip !== "todos" || busca.trim());

  const chips: { label: string; value: ChipStatus }[] = [
    { label: "Todos", value: "todos" },
    { label: "Pagos", value: "pagos" },
    { label: "Pendentes", value: "pendentes" },
    { label: "Vencidos", value: "atrasados" },
  ];

  const classeTotalGeral =
    resumoTotais.totalGeralCents > 0
      ? "text-success"
      : resumoTotais.totalGeralCents < 0
      ? "text-destructive"
      : "text-muted-foreground";

  // Entrada em verde com "+"; saída na cor do texto com "−". A cor de alerta fica só para o status "Venceu".
  const classeValor = (t: Transacao) => (t.type === "entry" ? "text-success" : "text-foreground");
  const textoValor = (t: Transacao) => `${t.type === "entry" ? "+" : "−"} ${formatCurrency(t.amountCents)}`;

  // Um único controle de status por saída: mostra o estado e, ao clicar, alterna pago/pendente.
  const renderStatus = (t: Transacao) => {
    if (t.type !== "exit") return <span className="text-xs text-muted-foreground">Entrada</span>;
    const pago = !!t.isPaid;
    const venceu = !pago && String(t.date) < hojeISO();
    const selo = pago ? (
      <Selo tom="sucesso" Icone={Check}>Pago</Selo>
    ) : venceu ? (
      <Selo tom="perigo" Icone={AlertCircle}>Venceu</Selo>
    ) : (
      <Selo tom="alerta" Icone={Clock}>Pendente</Selo>
    );
    if (!podeEditar) return selo;
    return (
      <button
        type="button"
        onClick={() => aoAlternarPago(t.id, !pago)}
        disabled={!!atualizandoPagoPorId[t.id]}
        className="inline-flex min-h-[44px] items-center rounded-md px-1 focus-ring disabled:opacity-60"
        aria-label={pago ? `${t.description}: pago. Voltar para pendente` : `${t.description}: ${venceu ? "venceu" : "pendente"}. Marcar como pago`}
        title={pago ? "Clique para voltar para pendente" : "Clique para marcar como pago"}
      >
        {selo}
      </button>
    );
  };

  return (
    <div>
      <CabecalhoConteudo
        titulo="Lançamentos"
        subtitulo={`Tudo o que entrou e saiu em ${mesPorExtenso(competenciaMensal)}`}
        acaoDireita={
          podeEditar ? (
            <button
              type="button"
              onClick={abrirNovo}
              className="btn btn-primario"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Novo lançamento
            </button>
          ) : null
        }
      />

      {falhou ? <ErroCarregar oQue="os lançamentos do mês" aoTentarDeNovo={carregarTransacoes} /> : null}

      <div className="surface-card-sm p-3 mb-4 flex flex-col sm:flex-row items-start sm:items-center gap-3">
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <button
              key={c.value}
              type="button"
              onClick={() => setChip(c.value)}
              aria-pressed={chip === c.value}
              className={[
                "min-h-[40px] px-3.5 rounded-md text-sm font-medium transition-smooth focus-ring",
                chip === c.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary",
              ].join(" ")}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="relative ml-auto w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar lançamento..."
            aria-label="Buscar lançamento"
            className="campo pl-9"
          />
        </div>
      </div>

      <div className="surface-card-sm p-3 mb-4 flex flex-col sm:flex-row items-start sm:items-center gap-5">
        <div>
          <p className="text-xs font-medium text-muted-foreground">Resultado (entradas − saídas)</p>
          <p className={`text-base font-semibold tabular-nums ${classeTotalGeral}`}>
            {formatCurrency(resumoTotais.totalGeralCents)}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">Já pago</p>
          <p className="text-base font-semibold tabular-nums text-success">
            {formatCurrency(resumoTotais.totalPagoCents)}
          </p>
        </div>
        <p className="text-xs text-muted-foreground sm:ml-auto">
          {plural(listaFiltrada.length, "lançamento", "lançamentos")} na lista.
        </p>
      </div>

      <div className="surface-card-sm p-3 mb-6 flex flex-col lg:flex-row gap-3 lg:items-end">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
          <label className="text-sm">
            <span className="block text-xs font-medium text-muted-foreground mb-1">Categoria</span>
            <select
              className="campo"
              value={filters.categoryId}
              onChange={(e) => setFilters({ ...filters, categoryId: e.target.value })}
            >
              <option value="">Todas</option>
              {categories.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm">
            <span className="block text-xs font-medium text-muted-foreground mb-1">Forma de pagamento</span>
            <select
              className="campo"
              value={filters.methodId}
              onChange={(e) => setFilters({ ...filters, methodId: e.target.value })}
            >
              <option value="">Todas</option>
              {methods.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm">
            <span className="block text-xs font-medium text-muted-foreground mb-1">Entrada ou saída</span>
            <select
              className="campo"
              value={filters.type}
              onChange={(e) => setFilters({ ...filters, type: e.target.value })}
            >
              <option value="">Todos</option>
              <option value="entry">Entrada</option>
              <option value="exit">Saída</option>
            </select>
          </label>
        </div>

        <div className="flex items-center gap-2 justify-between lg:justify-end">
          {pode("categories.read") ? (
            <Link
              href="/categories"
              className="text-sm font-medium text-primary hover:underline underline-offset-4"
            >
              Gerenciar categorias
            </Link>
          ) : null}
          <button
            type="button"
            className="btn btn-secundario btn-sm"
            onClick={limparFiltros}
          >
            Limpar filtros
          </button>
        </div>
      </div>

      <div className="surface-card overflow-hidden">
        {listaFiltrada.length === 0 ? (
          carregou && !falhou && !temFiltroAtivo ? (
            <EstadoVazio
              titulo={`Nenhum lançamento em ${mesPorExtenso(competenciaMensal)}`}
              texto="Lance o que entrou e o que saiu. Se já tiver contas fixas, use Recorrências para criá-las de uma vez."
              acao={
                podeEditar ? (
                  <button type="button" onClick={abrirNovo} className="btn btn-primario">
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Lançar o primeiro
                  </button>
                ) : undefined
              }
            />
          ) : (
            <EstadoVazio
              compacto
              humor="pensando"
              titulo={falhou ? "Não consegui montar a lista" : "Nada por aqui com esses filtros"}
              texto={falhou ? "Use o botão “Tentar de novo” acima." : "Tire algum filtro para ver mais lançamentos."}
              acao={
                !falhou ? (
                  <button type="button" className="btn btn-secundario btn-sm" onClick={limparFiltros}>
                    Limpar filtros
                  </button>
                ) : undefined
              }
            />
          )
        ) : (
          <>
          <ul className="md:hidden divide-y divide-border" aria-label="Lançamentos do mês">
            {listaFiltrada.map((t) => {
              const venceu = t.type === "exit" && !t.isPaid && String(t.date) < hojeISO();
              return (
                <li key={t.id} className={["p-4", venceu ? "bg-destructive/5" : ""].join(" ")}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium break-words">{t.description}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                        {formatarData(t.date)}
                        {t.categoryId ? ` · ${nomeCategoriaPorId.get(t.categoryId) ?? "-"}` : ""}
                        {t.paymentMethodId ? ` · ${nomeMetodoPorId.get(t.paymentMethodId) ?? "-"}` : ""}
                      </p>
                    </div>
                    <p className={["shrink-0 tabular-nums font-semibold whitespace-nowrap", classeValor(t)].join(" ")}>
                      {textoValor(t)}
                    </p>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    {renderStatus(t)}
                    {podeEditar ? (
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => abrirEditar(t)} className="w-11 h-11 flex items-center justify-center rounded-md hover:bg-secondary text-muted-foreground focus-ring" aria-label={`Editar ${t.description}`}>
                        <Pencil className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button type="button" onClick={() => setConfirmarExclusao(t)} className="w-11 h-11 flex items-center justify-center rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive focus-ring" aria-label={`Excluir ${t.description}`}>
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                    ) : null}
                  </div>
                  {erroPagoPorId[t.id] ? <p role="alert" className="mt-1 text-xs text-destructive">{erroPagoPorId[t.id]}</p> : null}
                </li>
              );
            })}
          </ul>
          <div className="hidden md:block overflow-x-auto relative">
            <table className="w-full text-sm">
              <caption className="sr-only">Lançamentos do mês</caption>
              <thead>
                <tr className="text-xs text-muted-foreground bg-muted/60 border-b border-border">
                  <Th>Data</Th>
                  <Th>Descrição</Th>
                  <Th>Situação</Th>
                  <Th alinhar="right">Valor</Th>
                  <Th alinhar="right" className="w-28" rotuloOculto="Ações" />
                </tr>
              </thead>
              <tbody>
                {listaFiltrada.map((t, idx) => {
                  const venceu = t.type === "exit" && !t.isPaid && String(t.date) < hojeISO();
                  const detalhe = [
                    t.categoryId ? nomeCategoriaPorId.get(t.categoryId) : null,
                    t.paymentMethodId ? nomeMetodoPorId.get(t.paymentMethodId) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ");

                  return (
                    <tr
                      key={t.id}
                      className={[
                        "transition-smooth",
                        idx < listaFiltrada.length - 1 ? "border-b" : "",
                        "border-border",
                        "hover:bg-muted/30",
                        venceu ? "bg-destructive/5" : "",
                      ].join(" ")}
                    >
                      <td className="px-5 py-3 tabular-nums text-muted-foreground whitespace-nowrap">{formatarData(t.date)}</td>
                      <td className="px-5 py-3">
                        <p className="font-medium">{t.description}</p>
                        {detalhe ? <p className="text-xs text-muted-foreground mt-0.5">{detalhe}</p> : null}
                      </td>
                      <td className="px-5 py-1.5">
                        {renderStatus(t)}
                        {erroPagoPorId[t.id] ? (
                          <p role="alert" className="text-xs leading-tight text-destructive max-w-[180px]">
                            {erroPagoPorId[t.id]}
                          </p>
                        ) : null}
                      </td>
                      <td className={["px-5 py-3 text-right tabular-nums font-semibold whitespace-nowrap", classeValor(t)].join(" ")}>
                        {textoValor(t)}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        {podeEditar ? (
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => abrirEditar(t)}
                            className="w-10 h-10 flex items-center justify-center rounded-md hover:bg-secondary text-muted-foreground transition-smooth focus-ring"
                            aria-label={`Editar ${t.description}`}
                            title="Editar"
                          >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmarExclusao(t)}
                            className="w-10 h-10 flex items-center justify-center rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-smooth focus-ring"
                            aria-label={`Excluir ${t.description}`}
                            title="Excluir"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      <ModalLancamento
        aberto={modalAberto}
        aoFechar={() => setModalAberto(false)}
        aoSalvar={salvar}
        transacaoInicial={transacaoEditando}
      />

      <ModalConfirmacao
        aberto={confirmarExclusao !== null}
        titulo="Excluir lançamento"
        mensagem={
          confirmarExclusao
            ? `Excluir "${confirmarExclusao.description}" (${formatCurrency(confirmarExclusao.amountCents)}, ${formatarData(confirmarExclusao.date)})? Não dá para desfazer.`
            : ""
        }
        aoConfirmar={excluir}
        aoCancelar={() => setConfirmarExclusao(null)}
        confirmando={excluindo}
      />
    </div>
  );
}
