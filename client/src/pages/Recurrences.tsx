import { plural } from "../lib/formato";
import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { CabecalhoConteudo } from "../components/CabecalhoConteudo";
import ModalConfirmacao from "../components/ModalConfirmacao";
import { useCompetenciaMensal } from "../context/CompetenciaMensalContext";
import { useAuth } from "../context/AuthContext";
import { EstadoVazio } from "../components/EstadoVazio";
import { ErroCarregar } from "../components/ErroCarregar";
import { Selo } from "../components/Selo";
import { useAviso } from "../context/AvisoContext";
import { PlayCircle, Plus, Repeat } from "lucide-react";

type Recurrence = {
  id: number;
  description: string;
  type: "entry" | "exit";
  group: "fixed" | "installment" | "entry";
  amountCents: number;
  categoryId: number | null;
  paymentMethodId: number | null;
  startDate: string;
  endDate: string | null;
  dayOfMonth: number;
  installmentTotal: number | null;
  status: "active" | "paused";
};

type Category = { id: number; name: string };
type PaymentMethod = { id: number; name: string };

const formatarMoeda = (centavos: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(centavos / 100);

const formatarData = (data: string | null) => {
  if (!data) return "-";
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano}`;
};

const traduzirGrupo = (grupo: string) => {
  if (grupo === "fixed") return "Fixo";
  if (grupo === "installment") return "Parcelado";
  return "Entrada";
};

// "2026-12" -> "dezembro de 2026"
const mesPorExtenso = (competencia: string) => {
  const [ano, mes] = competencia.split("-").map(Number);
  if (!ano || !mes) return competencia;
  return new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(new Date(ano, mes - 1, 1));
};

// Entrada em verde com "+", saída na cor do texto com "−": vermelho fica para o que exige ação.
const textoValor = (r: { type: "entry" | "exit"; amountCents: number }) =>
  `${r.type === "entry" ? "+" : "−"} ${formatarMoeda(r.amountCents)}`;
const classeValor = (r: { type: "entry" | "exit" }) => (r.type === "entry" ? "text-success" : "text-foreground");

const traduzirStatus = (status: string) => {
  if (status === "active") return "Ativa";
  return "Pausada";
};

export default function Recurrences() {
  const { competenciaMensal } = useCompetenciaMensal();
  const { pode } = useAuth();
  const { avisar } = useAviso();
  const podeEditar = pode("recurrences.write");
  const [recorrencias, setRecorrencias] = useState<Recurrence[]>([]);
  const [categorias, setCategorias] = useState<Category[]>([]);
  const [metodos, setMetodos] = useState<PaymentMethod[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [falhouCarregar, setFalhouCarregar] = useState(false);
  const [carregouLista, setCarregouLista] = useState(false);

  const [mostraFormulario, setMostraFormulario] = useState(false);
  const [editandoId, setEditandoId] = useState<number | null>(null);

  const [descricao, setDescricao] = useState("");
  const [tipo, setTipo] = useState<"entry" | "exit">("exit");
  const [grupo, setGrupo] = useState<"fixed" | "installment" | "entry">("fixed");
  const [valorReais, setValorReais] = useState("");
  const [categoriaId, setCategoriaId] = useState<number | null>(null);
  const [metodoId, setMetodoId] = useState<number | null>(null);
  const [dataInicio, setDataInicio] = useState("");
  const [dataFim, setDataFim] = useState("");
  const [diaDoMes, setDiaDoMes] = useState(1);
  const [totalParcelas, setTotalParcelas] = useState<number | null>(null);
  const [erroFormulario, setErroFormulario] = useState<string | null>(null);

  const [confirmarGeracao, setConfirmarGeracao] = useState(false);
  const [confirmarDelecao, setConfirmarDelecao] = useState<Recurrence | null>(null);

  useEffect(() => {
    carregarDados().catch(() => setFalhouCarregar(true));
  }, []);

  const tentarDeNovo = () => {
    setFalhouCarregar(false);
    carregarDados().catch(() => setFalhouCarregar(true));
  };

  const carregarDados = async () => {
    // Categorias e metodos so dao nome as colunas: sem permissao de ler, a tela segue sem eles.
    const [recs, cats, mets] = await Promise.all([
      api.getRecurrences(),
      api.getCategories().catch(() => []),
      api.getPaymentMethods().catch(() => []),
    ]);
    setRecorrencias(recs);
    setCategorias(cats);
    setMetodos(mets);
    setCarregouLista(true);
  };

  const nomeCategoria = (id: number | null) => {
    if (!id) return "-";
    return categorias.find((c) => c.id === id)?.name ?? "-";
  };

  const nomeMetodo = (id: number | null) => {
    if (!id) return "-";
    return metodos.find((m) => m.id === id)?.name ?? "-";
  };

  const recorrenciasAtivas = useMemo(() => recorrencias.filter((r) => r.status === "active"), [recorrencias]);
  // Entradas e saídas separadas: somar tudo misturava dinheiro que entra com dinheiro que sai.
  const { entramCents, saemCents } = useMemo(
    () =>
      recorrenciasAtivas.reduce(
        (acc, r) => {
          if (r.type === "entry") acc.entramCents += r.amountCents;
          else acc.saemCents += r.amountCents;
          return acc;
        },
        { entramCents: 0, saemCents: 0 },
      ),
    [recorrenciasAtivas],
  );

  const limparFormulario = () => {
    setDescricao("");
    setTipo("exit");
    setGrupo("fixed");
    setValorReais("");
    setCategoriaId(null);
    setMetodoId(null);
    setDataInicio("");
    setDataFim("");
    setDiaDoMes(1);
    setTotalParcelas(null);
    setEditandoId(null);
    setErroFormulario(null);
    setMostraFormulario(false);
  };

  const abrirNovaRecorrencia = () => {
    limparFormulario();
    setMostraFormulario(true);
  };

  const abrirEdicao = (rec: Recurrence) => {
    setEditandoId(rec.id);
    setDescricao(rec.description);
    setTipo(rec.type);
    setGrupo(rec.group);
    setValorReais((rec.amountCents / 100).toFixed(2).replace(".", ","));
    setCategoriaId(rec.categoryId);
    setMetodoId(rec.paymentMethodId);
    setDataInicio(rec.startDate);
    setDataFim(rec.endDate ?? "");
    setDiaDoMes(rec.dayOfMonth);
    setTotalParcelas(rec.installmentTotal);
    setErroFormulario(null);
    setMostraFormulario(true);
  };

  const validarFormulario = (): string | null => {
    if (!descricao.trim()) return "Descrição é obrigatória.";
    const valorNumerico = parseFloat(valorReais.replace(",", "."));
    if (isNaN(valorNumerico) || valorNumerico <= 0) return "Valor deve ser maior que zero.";
    if (!categoriaId) return "Categoria é obrigatória.";
    if (!metodoId) return "Método é obrigatório.";
    if (!dataInicio) return "Data de início é obrigatória.";
    if (diaDoMes < 1 || diaDoMes > 31) return "Dia do mês deve estar entre 1 e 31.";

    if (tipo === "entry" && grupo !== "entry") return "Para entradas, o grupo deve ser 'Entrada'.";
    if (tipo === "exit" && grupo === "entry") return "Para saídas, o grupo não pode ser 'Entrada'.";
    if (grupo === "installment") {
      if (!dataFim) return "Data fim é obrigatória para parcelados.";
      if (!totalParcelas || totalParcelas < 1) return "Total de parcelas é obrigatório para parcelados.";
    }
    return null;
  };

  const salvar = async () => {
    const erro = validarFormulario();
    if (erro) {
      setErroFormulario(erro);
      return;
    }
    setErroFormulario(null);
    setCarregando(true);
    try {
      const amountCents = Math.round(parseFloat(valorReais.replace(",", ".")) * 100);
      const payload: any = {
        description: descricao.trim(),
        type: tipo,
        group: grupo,
        amountCents,
        categoryId: categoriaId,
        paymentMethodId: metodoId,
        startDate: dataInicio,
        endDate: dataFim ? dataFim : null,
        dayOfMonth: diaDoMes,
        installmentTotal: grupo === "installment" ? totalParcelas : null,
      };

      if (!editandoId) payload.status = "active";

      if (editandoId) {
        await api.updateRecurrence(editandoId, payload);
      } else {
        await api.createRecurrence(payload);
      }

      await carregarDados();
      avisar(editandoId ? "Recorrência atualizada." : "Recorrência criada.");
      limparFormulario();
    } catch (err) {
      // Erro dentro do formulário aberto, onde a pessoa está olhando.
      setErroFormulario(err instanceof Error ? err.message : "Não foi possível salvar. Tente de novo.");
    } finally {
      setCarregando(false);
    }
  };

  const alterarStatus = async (id: number, status: "active" | "paused") => {
    setCarregando(true);
    try {
      await api.updateRecurrence(id, { status });
      await carregarDados();
      avisar(status === "paused" ? "Recorrência pausada. Ela não cria lançamentos novos." : "Recorrência reativada.");
    } catch (err) {
      avisar(err instanceof Error ? err.message : "Não consegui mudar a situação. Tente de novo.", "erro");
    } finally {
      setCarregando(false);
    }
  };

  const deletarRecorrencia = async () => {
    if (!confirmarDelecao) return;
    setCarregando(true);
    try {
      const result = await api.deleteRecurrence(confirmarDelecao.id);
      await carregarDados();
      const deletadas = Number(result?.deletedUnpaidTransactions ?? 0);
      const desvinculadas = Number(result?.detachedPaidTransactions ?? 0);
      avisar(
        `Recorrência excluída. ${plural(deletadas, "lançamento não pago removido", "lançamentos não pagos removidos")} e ${plural(desvinculadas, "pago mantido", "pagos mantidos")} no histórico.`,
      );
    } catch (err) {
      avisar(err instanceof Error ? err.message : "Não consegui excluir. Tente de novo.", "erro");
    } finally {
      setConfirmarDelecao(null);
      setCarregando(false);
    }
  };

  const gerarMes = async () => {
    setConfirmarGeracao(false);
    setCarregando(true);
    try {
      const transacoes = await api.generateRecurrences(competenciaMensal);
      avisar(
        transacoes.length === 0
          ? `Nada novo para criar em ${mesPorExtenso(competenciaMensal)}: os lançamentos já existem.`
          : `${plural(transacoes.length, "lançamento criado", "lançamentos criados")} em ${mesPorExtenso(competenciaMensal)}.`,
      );
    } catch (err) {
      avisar(err instanceof Error ? err.message : "Não consegui criar os lançamentos do mês. Tente de novo.", "erro");
    } finally {
      setCarregando(false);
    }
  };

  return (
    <div>
      <CabecalhoConteudo
        titulo="Recorrências"
        subtitulo="Contas e entradas que se repetem todo mês"
        acaoDireita={
          podeEditar ? (
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-secundario"
              onClick={() => setConfirmarGeracao(true)}
              disabled={carregando}
            >
              <PlayCircle className="w-4 h-4" aria-hidden="true" />
              Criar lançamentos do mês
            </button>
            <button
              type="button"
              className="btn btn-primario"
              onClick={abrirNovaRecorrencia}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Nova recorrência
            </button>
          </div>
          ) : null
        }
      />

      {falhouCarregar ? <ErroCarregar oQue="as recorrências" aoTentarDeNovo={tentarDeNovo} /> : null}

      <div className="surface-card-sm p-4 mb-6 flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <div className="flex items-center gap-2">
          <Repeat className="w-4 h-4 text-primary" aria-hidden="true" />
          <span className="text-sm">
            <span className="font-semibold">{recorrenciasAtivas.length}</span>{" "}
            {recorrenciasAtivas.length === 1 ? "recorrência ativa" : "recorrências ativas"}
          </span>
        </div>
        <span className="text-sm text-muted-foreground">
          Por mês, entram <span className="font-semibold text-success tabular-nums">{formatarMoeda(entramCents)}</span> e saem{" "}
          <span className="font-semibold text-foreground tabular-nums">{formatarMoeda(saemCents)}</span>
        </span>
      </div>
      <p className="text-xs text-muted-foreground mb-6 -mt-3">
        Uma recorrência só vira lançamento quando você usa “Criar lançamentos do mês”, no mês que estiver selecionado.
      </p>

      {mostraFormulario ? (
        <div className="surface-card p-6 mb-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h3 className="text-sm font-semibold">
              {editandoId ? "Editar recorrência" : "Nova recorrência"}
            </h3>
            <button
              type="button"
              className="text-sm text-muted-foreground hover:text-foreground transition-smooth focus-ring rounded-md px-3 py-2.5"
              onClick={limparFormulario}
            >
              Fechar
            </button>
          </div>

          {erroFormulario ? (
            <div role="alert" className="mb-4 p-3 rounded-md border border-destructive/30 bg-destructive/10 text-destructive text-sm font-medium">
              {erroFormulario}
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="sm:col-span-2">
              <span className="block text-xs font-medium text-muted-foreground mb-1">Descrição</span>
              <input
                className="campo"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Ex: Aluguel, Netflix..."
              />
            </label>

            <label>
              <span className="block text-xs font-medium text-muted-foreground mb-1">É uma entrada ou uma saída?</span>
              <select
                className="campo"
                value={tipo}
                onChange={(e) => {
                  const novo = e.target.value as "entry" | "exit";
                  setTipo(novo);
                  if (novo === "entry") setGrupo("entry");
                  if (novo === "exit" && grupo === "entry") setGrupo("fixed");
                }}
              >
                <option value="exit">Saída</option>
                <option value="entry">Entrada</option>
              </select>
            </label>

            <label>
              <span className="block text-xs font-medium text-muted-foreground mb-1">Como se repete?</span>
              <select
                className="campo"
                value={grupo}
                onChange={(e) => setGrupo(e.target.value as any)}
                disabled={tipo === "entry"}
              >
                <option value="fixed">Fixo: mesmo valor todo mês</option>
                <option value="installment">Parcelado: tem data para acabar</option>
                <option value="entry">Entrada</option>
              </select>
            </label>

            <label>
              <span className="block text-xs font-medium text-muted-foreground mb-1">Valor (R$)</span>
              <input
                className="campo tabular-nums"
                value={valorReais}
                onChange={(e) => setValorReais(e.target.value)}
                placeholder="0,00"
                inputMode="decimal"
              />
            </label>

            <label>
              <span className="block text-xs font-medium text-muted-foreground mb-1">Categoria</span>
              <select
                className="campo"
                value={categoriaId ?? ""}
                onChange={(e) => setCategoriaId(e.target.value ? parseInt(e.target.value) : null)}
              >
                <option value="">Selecione</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span className="block text-xs font-medium text-muted-foreground mb-1">Forma de pagamento</span>
              <select
                className="campo"
                value={metodoId ?? ""}
                onChange={(e) => setMetodoId(e.target.value ? parseInt(e.target.value) : null)}
              >
                <option value="">Selecione</option>
                {metodos.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span className="block text-xs font-medium text-muted-foreground mb-1">Começa em</span>
              <input
                type="date"
                className="campo"
                value={dataInicio}
                onChange={(e) => setDataInicio(e.target.value)}
              />
            </label>

            <label>
              <span className="block text-xs font-medium text-muted-foreground mb-1">
                {grupo === "installment" ? "Termina em" : "Termina em (opcional)"}
              </span>
              <input
                type="date"
                className="campo"
                value={dataFim}
                onChange={(e) => setDataFim(e.target.value)}
              />
            </label>

            <label>
              <span className="block text-xs font-medium text-muted-foreground mb-1">Dia do mês em que vence</span>
              <input
                type="number"
                min={1}
                max={31}
                className="campo tabular-nums"
                value={diaDoMes}
                onChange={(e) => setDiaDoMes(parseInt(e.target.value) || 1)}
              />
            </label>

            {grupo === "installment" ? (
              <label>
                <span className="block text-xs font-medium text-muted-foreground mb-1">Total de parcelas</span>
                <input
                  type="number"
                  min={1}
                  className="campo tabular-nums"
                  value={totalParcelas ?? ""}
                  onChange={(e) => setTotalParcelas(e.target.value ? parseInt(e.target.value) : null)}
                />
              </label>
            ) : null}
          </div>

          <div className="flex items-center justify-end gap-2 mt-5">
            <button
              type="button"
              className="btn btn-secundario"
              onClick={limparFormulario}
              disabled={carregando}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primario"
              onClick={salvar}
              disabled={carregando}
            >
              {carregando ? "Salvando..." : editandoId ? "Salvar" : "Criar"}
            </button>
          </div>
        </div>
      ) : null}

      <div className="surface-card overflow-hidden">
        {recorrencias.length === 0 && carregouLista ? (
          <EstadoVazio
            titulo="Nenhuma recorrência ainda"
            texto="Aluguel, internet, salário: cadastre o que se repete todo mês e crie os lançamentos de uma vez."
            acao={
              podeEditar ? (
                <button type="button" className="btn btn-primario" onClick={abrirNovaRecorrencia}>
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Nova recorrência
                </button>
              ) : undefined
            }
          />
        ) : null}
        <ul className="md:hidden divide-y divide-border" aria-label="Recorrências">
          {recorrencias.map((rec) => (
            <li key={rec.id} className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium break-words">{rec.description}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Dia {rec.dayOfMonth} · {nomeCategoria(rec.categoryId)} · {nomeMetodo(rec.paymentMethodId)}
                  </p>
                </div>
                <p className={["shrink-0 tabular-nums font-semibold whitespace-nowrap", classeValor(rec)].join(" ")}>{textoValor(rec)}</p>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-1 gap-y-1">
                <span className="mr-1">
                  <Selo tom={rec.status === "active" ? "sucesso" : "neutro"}>{traduzirStatus(rec.status)}</Selo>
                </span>
                {podeEditar ? (
                <>
                <button type="button" className="text-xs font-medium text-muted-foreground px-3 py-3 rounded-md focus-ring" onClick={() => abrirEdicao(rec)}>Editar</button>
                {rec.status === "active" ? (
                  <button type="button" className="text-xs font-medium text-muted-foreground px-3 py-2.5 rounded-md focus-ring" onClick={() => alterarStatus(rec.id, "paused")}>Pausar</button>
                ) : (
                  <button type="button" className="text-xs font-medium text-muted-foreground px-3 py-2.5 rounded-md focus-ring" onClick={() => alterarStatus(rec.id, "active")}>Reativar</button>
                )}
                <button type="button" className="text-xs font-medium text-destructive px-3 py-2.5 rounded-md focus-ring" onClick={() => setConfirmarDelecao(rec)}>Excluir</button>
                </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        <div className="hidden md:block overflow-x-auto relative">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground bg-muted/60 border-b border-border">
                <th scope="col" className="text-left font-medium px-5 py-3">Descrição</th>
                <th scope="col" className="text-left font-medium px-5 py-3">Categoria</th>
                <th scope="col" className="text-left font-medium px-5 py-3">Forma de pagamento</th>
                <th scope="col" className="text-left font-medium px-5 py-3">Dia do mês</th>
                <th scope="col" className="text-left font-medium px-5 py-3">Situação</th>
                <th scope="col" className="text-right font-medium px-5 py-3">Valor</th>
                <th scope="col" className="text-right font-medium px-5 py-3 w-56"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {recorrencias.map((rec, idx) => (
                <tr
                  key={rec.id}
                  className={[
                    "group hover:bg-muted/30 transition-smooth",
                    idx < recorrencias.length - 1 ? "border-b border-border" : "",
                  ].join(" ")}
                >
                  <td className="px-5 py-3.5 font-medium">{rec.description}</td>
                  <td className="px-5 py-3.5 text-muted-foreground">{nomeCategoria(rec.categoryId)}</td>
                  <td className="px-5 py-3.5 text-muted-foreground">{nomeMetodo(rec.paymentMethodId)}</td>
                  <td className="px-5 py-3.5 tabular-nums text-muted-foreground">{rec.dayOfMonth}</td>
                  <td className="px-5 py-3.5">
                    <Selo tom={rec.status === "active" ? "sucesso" : "neutro"}>{traduzirStatus(rec.status)}</Selo>
                    <span className="block text-xs text-muted-foreground mt-1">{traduzirGrupo(rec.group)}</span>
                  </td>
                  <td className={["px-5 py-3.5 text-right tabular-nums font-semibold whitespace-nowrap", classeValor(rec)].join(" ")}>
                    {textoValor(rec)}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    {podeEditar ? (
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        className="text-xs font-medium text-muted-foreground hover:text-foreground transition-smooth focus-ring rounded-md px-3 py-2.5"
                        onClick={() => abrirEdicao(rec)}
                      >
                        Editar
                      </button>

                      {rec.status === "active" ? (
                        <>
                          <button
                            type="button"
                            className="text-xs font-medium text-muted-foreground hover:text-foreground transition-smooth focus-ring rounded-md px-3 py-2.5"
                            onClick={() => alterarStatus(rec.id, "paused")}
                          >
                            Pausar
                          </button>
                          <button
                            type="button"
                            className="text-xs font-medium text-muted-foreground hover:text-destructive transition-smooth focus-ring rounded-md px-3 py-2.5"
                            onClick={() => setConfirmarDelecao(rec)}
                          >
                            Excluir
                          </button>
                        </>
                      ) : rec.status === "paused" ? (
                        <>
                          <button
                            type="button"
                            className="text-xs font-medium text-muted-foreground hover:text-foreground transition-smooth focus-ring rounded-md px-3 py-2.5"
                            onClick={() => alterarStatus(rec.id, "active")}
                          >
                            Reativar
                          </button>
                          <button
                            type="button"
                            className="text-xs font-medium text-muted-foreground hover:text-destructive transition-smooth focus-ring rounded-md px-3 py-2.5"
                            onClick={() => setConfirmarDelecao(rec)}
                          >
                            Excluir
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="text-xs font-medium text-muted-foreground hover:text-foreground transition-smooth focus-ring rounded-md px-3 py-2.5"
                          onClick={() => alterarStatus(rec.id, "active")}
                        >
                          Reativar
                        </button>
                      )}
                    </div>
                    ) : null}
                  </td>
                </tr>
              ))}

            </tbody>
          </table>
        </div>
      </div>

      <ModalConfirmacao
        aberto={Boolean(confirmarDelecao)}
        titulo="Excluir recorrência"
        mensagem={
          confirmarDelecao
            ? `Excluir a recorrência “${confirmarDelecao.description}”? Os lançamentos dela que ainda não foram pagos serão removidos. Os já pagos continuam no histórico.`
            : ""
        }
        aoConfirmar={deletarRecorrencia}
        aoCancelar={() => setConfirmarDelecao(null)}
        confirmando={carregando}
        textoConfirmar="Excluir"
        textoCancelar="Cancelar"
        varianteConfirmar="destrutivo"
      />

      <ModalConfirmacao
        aberto={confirmarGeracao}
        titulo="Criar lançamentos do mês"
        mensagem={`Vou criar, para ${mesPorExtenso(competenciaMensal)}, os lançamentos de todas as recorrências ativas. Os que já existem não são repetidos.`}
        aoConfirmar={gerarMes}
        aoCancelar={() => setConfirmarGeracao(false)}
        confirmando={carregando}
        textoConfirmar="Criar lançamentos"
        textoCancelar="Cancelar"
        varianteConfirmar="primario"
      />
    </div>
  );
}
