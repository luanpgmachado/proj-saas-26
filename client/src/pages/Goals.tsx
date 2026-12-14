import { formatarData, hojeISO } from "../lib/formato";
import { EstadoVazio } from "../components/EstadoVazio";
import { ErroCarregar } from "../components/ErroCarregar";
import { Stacky } from "../components/Stacky";
import { useAviso } from "../context/AvisoContext";
import Modal from "../components/Modal";
import { useState, useEffect } from "react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import ModalConfirmacao from "../components/ModalConfirmacao";
import { CabecalhoConteudo } from "../components/CabecalhoConteudo";
import { Plus, X } from "lucide-react";

const formatCurrency = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

type Goal = {
  id: number;
  name: string;
  targetCents: number;
  currentCents: number;
  progressPercent: number;
};

type Contribution = {
  id: number;
  goalId: number;
  date: string;
  amountCents: number;
};

export default function Goals() {
  const { pode } = useAuth();
  const { avisar } = useAviso();
  const podeEditar = pode("goals.write");
  const [goals, setGoals] = useState<Goal[]>([]);
  const [contributions, setContributions] = useState<Record<number, Contribution[]>>({});
  const [expandedGoal, setExpandedGoal] = useState<number | null>(null);

  const [modalMeta, setModalMeta] = useState(false);
  const [editandoMeta, setEditandoMeta] = useState<Goal | null>(null);
  const [formMeta, setFormMeta] = useState({ name: "", targetCents: "" });
  const [salvandoMeta, setSalvandoMeta] = useState(false);

  const [modalAporte, setModalAporte] = useState<number | null>(null);
  const [formAporte, setFormAporte] = useState({ date: "", amountCents: "" });
  const [salvandoAporte, setSalvandoAporte] = useState(false);

  const [confirmarExclusaoMeta, setConfirmarExclusaoMeta] = useState<number | null>(null);
  const [confirmarExclusaoAporte, setConfirmarExclusaoAporte] = useState<number | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const [erroForm, setErroForm] = useState("");
  const [falhouCarregar, setFalhouCarregar] = useState(false);
  const [carregou, setCarregou] = useState(false);

  const carregarDados = () => {
    setFalhouCarregar(false);
    api
      .getGoals()
      .then((lista) => {
        setGoals(lista);
        setCarregou(true);
      })
      .catch(() => setFalhouCarregar(true));
  };

  useEffect(() => {
    carregarDados();
  }, []);

  const carregarContribuicoes = async (goalId: number) => {
    if (expandedGoal === goalId) {
      setExpandedGoal(null);
      return;
    }
    try {
      const contribs = await api.getGoalContributions(goalId);
      setContributions((prev) => ({ ...prev, [goalId]: contribs }));
      setExpandedGoal(goalId);
    } catch (err) {
      avisar(err instanceof Error ? err.message : "Não consegui abrir o histórico. Tente de novo.", "erro");
    }
  };

  const abrirNovaMeta = () => {
    setEditandoMeta(null);
    setFormMeta({ name: "", targetCents: "" });
    setErroForm("");
    setModalMeta(true);
  };

  const abrirEditarMeta = (g: Goal) => {
    setEditandoMeta(g);
    setFormMeta({ name: g.name, targetCents: (g.targetCents / 100).toString() });
    setErroForm("");
    setModalMeta(true);
  };

  const salvarMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvandoMeta(true);
    setErroForm("");
    try {
      const data = { name: formMeta.name, targetCents: Math.round(parseFloat(formMeta.targetCents) * 100) };
      if (editandoMeta) {
        await api.updateGoal(editandoMeta.id, data);
      } else {
        await api.createGoal(data);
      }
      setModalMeta(false);
      avisar(editandoMeta ? "Meta atualizada." : "Meta criada. Agora é só ir guardando.");
      carregarDados();
    } catch (err) {
      setErroForm(err instanceof Error ? err.message : "Não foi possível salvar. Tente de novo.");
    } finally {
      setSalvandoMeta(false);
    }
  };

  const excluirMeta = async () => {
    if (!confirmarExclusaoMeta) return;
    setExcluindo(true);
    try {
      await api.deleteGoal(confirmarExclusaoMeta);
      setConfirmarExclusaoMeta(null);
      avisar("Meta excluída.");
      carregarDados();
      setExpandedGoal(null);
    } catch (err) {
      setConfirmarExclusaoMeta(null);
      avisar(err instanceof Error ? err.message : "Não consegui excluir. Tente de novo.", "erro");
    } finally {
      setExcluindo(false);
    }
  };

  const abrirAporte = (goalId: number) => {
    // Data local, não UTC: à noite o "hoje" em UTC já seria amanhã.
    setFormAporte({ date: hojeISO(), amountCents: "" });
    setErroForm("");
    setModalAporte(goalId);
  };

  const salvarAporte = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalAporte) return;
    setSalvandoAporte(true);
    setErroForm("");
    try {
      await api.createGoalContribution(modalAporte, {
        date: formAporte.date,
        amountCents: Math.round(parseFloat(formAporte.amountCents) * 100),
      });
      const metaId = modalAporte;
      setModalAporte(null);
      avisar("Valor guardado na meta.");
      carregarDados();
      if (expandedGoal === metaId) {
        const contribs = await api.getGoalContributions(metaId);
        setContributions((prev) => ({ ...prev, [metaId]: contribs }));
      }
    } catch (err) {
      setErroForm(err instanceof Error ? err.message : "Não foi possível guardar. Tente de novo.");
    } finally {
      setSalvandoAporte(false);
    }
  };

  const excluirAporte = async () => {
    if (!confirmarExclusaoAporte) return;
    setExcluindo(true);
    try {
      await api.deleteGoalContribution(confirmarExclusaoAporte);
      setConfirmarExclusaoAporte(null);
      avisar("Registro removido da meta.");
      carregarDados();
      if (expandedGoal) {
        const contribs = await api.getGoalContributions(expandedGoal);
        setContributions((prev) => ({ ...prev, [expandedGoal]: contribs }));
      }
    } catch (err) {
      setConfirmarExclusaoAporte(null);
      avisar(err instanceof Error ? err.message : "Não consegui remover. Tente de novo.", "erro");
    } finally {
      setExcluindo(false);
    }
  };

  return (
    <div>
      <CabecalhoConteudo
        titulo="Metas"
        subtitulo="O que você quer juntar e quanto já guardou"
        acaoDireita={
          podeEditar ? (
            <button
              type="button"
              className="btn btn-primario"
              onClick={abrirNovaMeta}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Nova meta
            </button>
          ) : null
        }
      />

      {falhouCarregar ? <ErroCarregar oQue="as metas" aoTentarDeNovo={carregarDados} /> : null}

      {goals.length === 0 && carregou && !falhouCarregar ? (
        <div className="surface-card">
          <EstadoVazio
            humor="feliz"
            titulo="Você ainda não tem metas"
            texto="Uma viagem, uma reserva de emergência, uma entrada: dê um nome ao objetivo e vá guardando aos poucos."
            acao={
              podeEditar ? (
                <button type="button" className="btn btn-primario" onClick={abrirNovaMeta}>
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Criar a primeira meta
                </button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="space-y-4">
          {goals.map((goal) => (
            <div className="surface-card p-6" key={goal.id}>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{goal.name}</p>
                  <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                    Você já guardou {formatCurrency(goal.currentCents)} de {formatCurrency(goal.targetCents)}
                  </p>
                </div>
                {podeEditar ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="btn btn-secundario btn-sm"
                    onClick={() => abrirEditarMeta(goal)}
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    className="btn btn-perigo btn-sm"
                    onClick={() => setConfirmarExclusaoMeta(goal.id)}
                  >
                    Excluir
                  </button>
                </div>
                ) : null}
              </div>

              <div className="mt-4">
                <div
                  className="h-2 rounded-full bg-muted overflow-hidden"
                  role="progressbar"
                  aria-label={`Progresso da meta ${goal.name}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(Math.max(0, Math.min(100, goal.progressPercent ?? 0)))}
                >
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${Math.max(0, Math.min(100, goal.progressPercent ?? 0))}%` }}
                  />
                </div>
                <div className="mt-3 flex items-center justify-between gap-3">
                  {goal.progressPercent >= 100 ? (
                    <span className="flex items-center gap-2 text-sm font-medium text-success">
                      <Stacky humor="comemorando" className="w-6 h-8" />
                      Meta alcançada. Parabéns!
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      <span className="font-medium tabular-nums text-foreground">{Math.round(goal.progressPercent)}%</span> do caminho
                      {" "}· faltam <span className="tabular-nums">{formatCurrency(Math.max(goal.targetCents - goal.currentCents, 0))}</span>
                    </span>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="btn btn-secundario btn-sm"
                      onClick={() => carregarContribuicoes(goal.id)}
                    >
                      {expandedGoal === goal.id ? "Ocultar histórico" : "Ver histórico"}
                    </button>
                    {podeEditar ? (
                      <button
                        type="button"
                        className="btn btn-primario btn-sm"
                        onClick={() => abrirAporte(goal.id)}
                      >
                        + Guardar dinheiro
                      </button>
                    ) : null}
                  </div>
                </div>

                {expandedGoal === goal.id && contributions[goal.id] ? (
                  <div className="mt-5 surface-card-sm p-4">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold">Quanto você já guardou</p>
                    </div>
                    {contributions[goal.id].length === 0 ? (
                      <p className="text-sm text-muted-foreground mt-2">Você ainda não guardou nada nesta meta. Use “Guardar dinheiro” para registrar o primeiro valor.</p>
                    ) : (
                      <div className="mt-3 overflow-x-auto relative">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="text-xs text-muted-foreground bg-muted/60 border-b border-border">
                              <th scope="col" className="text-left font-medium px-4 py-2">Data</th>
                              <th scope="col" className="text-right font-medium px-4 py-2">Valor</th>
                              <th scope="col" className="text-right font-medium px-4 py-2 w-24"><span className="sr-only">Ações</span></th>
                            </tr>
                          </thead>
                          <tbody>
                            {contributions[goal.id].map((c, idx) => (
                              <tr
                                key={c.id}
                                className={[
                                  "hover:bg-muted/30 transition-smooth",
                                  idx < contributions[goal.id].length - 1 ? "border-b border-border" : "",
                                ].join(" ")}
                              >
                                <td className="px-4 py-2.5 text-muted-foreground tabular-nums">{formatarData(c.date)}</td>
                                <td className="px-4 py-2.5 text-right tabular-nums font-medium">{formatCurrency(c.amountCents)}</td>
                                <td className="px-4 py-2.5 text-right">
                                  {podeEditar ? (
                                    <button
                                      type="button"
                                      className="text-sm font-medium text-destructive hover:underline underline-offset-4 px-2 py-3 focus-ring rounded-md"
                                      onClick={() => setConfirmarExclusaoAporte(c.id)}
                                    >
                                      Excluir
                                    </button>
                                  ) : null}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}

      {modalMeta ? (
        <Modal fecharAoClicarFora={false} aoFechar={() => setModalMeta(false)} rotulo={editandoMeta ? "Editar meta" : "Nova meta"} largura="max-w-[520px]">
          <div className="p-0">
            <div className="px-6 pt-6 pb-0 flex items-center justify-between gap-4">
              <h3 className="text-lg font-semibold">{editandoMeta ? "Editar meta" : "Nova meta"}</h3>
              <button
                type="button"
                onClick={() => setModalMeta(false)}
                className="w-10 h-10 flex items-center justify-center rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground transition-smooth focus-ring"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={salvarMeta} className="px-6 py-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="sm:col-span-2">
                  <span className="block text-xs font-medium text-muted-foreground mb-1">Nome da meta</span>
                  <input
                    type="text"
                    value={formMeta.name}
                    onChange={(e) => setFormMeta({ ...formMeta, name: e.target.value })}
                    required
                    className="campo"
                  />
                </label>

                <label className="sm:col-span-2">
                  <span className="block text-xs font-medium text-muted-foreground mb-1">Quanto você quer juntar (R$)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formMeta.targetCents}
                    onChange={(e) => setFormMeta({ ...formMeta, targetCents: e.target.value })}
                    required
                    className="campo tabular-nums"
                  />
                </label>
              </div>

              {erroForm ? <p role="alert" className="mt-4 text-sm font-medium text-destructive">{erroForm}</p> : null}

              <div className="flex items-center justify-end gap-2 mt-6">
                <button
                  type="button"
                  onClick={() => setModalMeta(false)}
                  className="btn btn-secundario"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoMeta}
                  className="btn btn-primario"
                >
                  {salvandoMeta ? "Salvando..." : "Salvar"}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      ) : null}

      {modalAporte !== null ? (
        <Modal fecharAoClicarFora={false} aoFechar={() => setModalAporte(null)} rotulo="Guardar dinheiro" largura="max-w-[520px]">
          <div className="p-0">
            <div className="px-6 pt-6 pb-0 flex items-center justify-between gap-4">
              <h3 className="text-lg font-semibold">Guardar dinheiro na meta</h3>
              <button
                type="button"
                onClick={() => setModalAporte(null)}
                className="w-10 h-10 flex items-center justify-center rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground transition-smooth focus-ring"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={salvarAporte} className="px-6 py-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label>
                  <span className="block text-xs font-medium text-muted-foreground mb-1">Data</span>
                  <input
                    type="date"
                    value={formAporte.date}
                    onChange={(e) => setFormAporte({ ...formAporte, date: e.target.value })}
                    required
                    className="campo tabular-nums"
                  />
                </label>
                <label>
                  <span className="block text-xs font-medium text-muted-foreground mb-1">Valor (R$)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formAporte.amountCents}
                    onChange={(e) => setFormAporte({ ...formAporte, amountCents: e.target.value })}
                    required
                    className="campo tabular-nums"
                  />
                </label>
              </div>

              {erroForm ? <p role="alert" className="mt-4 text-sm font-medium text-destructive">{erroForm}</p> : null}

              <div className="flex items-center justify-end gap-2 mt-6">
                <button
                  type="button"
                  onClick={() => setModalAporte(null)}
                  className="btn btn-secundario"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvandoAporte}
                  className="btn btn-primario"
                >
                  {salvandoAporte ? "Salvando..." : "Salvar"}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      ) : null}

      <ModalConfirmacao
        aberto={confirmarExclusaoMeta !== null}
        titulo="Excluir meta"
        mensagem="Excluir esta meta? O histórico de valores guardados nela também será apagado. Não dá para desfazer."
        aoConfirmar={excluirMeta}
        aoCancelar={() => setConfirmarExclusaoMeta(null)}
        confirmando={excluindo}
      />

      <ModalConfirmacao
        aberto={confirmarExclusaoAporte !== null}
        titulo="Remover valor guardado"
        mensagem="Remover este valor da meta? O progresso da meta diminui."
        aoConfirmar={excluirAporte}
        aoCancelar={() => setConfirmarExclusaoAporte(null)}
        confirmando={excluindo}
      />
    </div>
  );
}

