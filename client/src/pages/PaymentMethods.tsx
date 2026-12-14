import Modal from "../components/Modal";
import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import ModalConfirmacao from "../components/ModalConfirmacao";
import { CabecalhoConteudo } from "../components/CabecalhoConteudo";
import { EstadoVazio } from "../components/EstadoVazio";
import { ErroCarregar } from "../components/ErroCarregar";
import { useAviso } from "../context/AvisoContext";
import {
  Plus,
  CreditCard,
  Wallet,
  Pencil,
  Trash2,
  ArrowRightLeft,
  Banknote,
} from "lucide-react";

type PaymentMethod = {
  id: number;
  name: string;
  type: string;
  isCard: boolean;
  paidInMonth: boolean;
  closingDay: number | null;
  dueDay: number | null;
};

type FormData = {
  name: string;
  type: string;
  isCard: boolean;
  paidInMonth: boolean;
  closingDay: string;
  dueDay: string;
};

const emptyForm: FormData = {
  name: "",
  type: "cash",
  isCard: false,
  paidInMonth: true,
  closingDay: "",
  dueDay: "",
};

const rotuloTipo = (tipo: string) => {
  if (tipo === "cash") return "Dinheiro";
  if (tipo === "transfer") return "Transferência";
  if (tipo === "debit") return "Débito";
  if (tipo === "credit_card") return "Cartão de crédito";
  return tipo.toUpperCase();
};

const iconeMetodo = (m: PaymentMethod) => {
  if (m.isCard) return CreditCard;
  if (m.type === "cash") return Banknote;
  if (m.type === "transfer") return ArrowRightLeft;
  return Wallet;
};

export default function PaymentMethods() {
  const { pode } = useAuth();
  const { avisar } = useAviso();
  const podeEditar = pode("payment_methods.write");
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [modalAberto, setModalAberto] = useState(false);
  const [editando, setEditando] = useState<PaymentMethod | null>(null);
  const [form, setForm] = useState<FormData>(emptyForm);
  const [salvando, setSalvando] = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState<number | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const [erroForm, setErroForm] = useState("");
  const [falhouCarregar, setFalhouCarregar] = useState(false);

  const carregarDados = () => {
    setFalhouCarregar(false);
    api.getPaymentMethods().then(setMethods).catch(() => setFalhouCarregar(true));
  };

  useEffect(() => {
    carregarDados();
  }, []);

  const abrirNovo = () => {
    setEditando(null);
    setForm(emptyForm);
    setErroForm("");
    setModalAberto(true);
  };

  const abrirEditar = (m: PaymentMethod) => {
    setEditando(m);
    setForm({
      name: m.name,
      // O tipo é a única fonte da verdade: cartão de crédito é cartão (antes havia um segundo campo que podia discordar).
      type: m.isCard ? "credit_card" : m.type,
      isCard: m.isCard,
      paidInMonth: m.paidInMonth,
      closingDay: m.closingDay?.toString() || "",
      dueDay: m.dueDay?.toString() || "",
    });
    setErroForm("");
    setModalAberto(true);
  };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    setErroForm("");
    try {
      const ehCartao = form.type === "credit_card";
      const data = {
        name: form.name,
        type: form.type,
        isCard: ehCartao,
        paidInMonth: form.paidInMonth,
        closingDay: ehCartao && form.closingDay ? parseInt(form.closingDay) : null,
        dueDay: ehCartao && form.dueDay ? parseInt(form.dueDay) : null,
      };
      if (editando) {
        await api.updatePaymentMethod(editando.id, data);
      } else {
        await api.createPaymentMethod(data);
      }
      setModalAberto(false);
      avisar(editando ? "Forma de pagamento atualizada." : "Forma de pagamento criada.");
      carregarDados();
    } catch (err) {
      setErroForm(err instanceof Error ? err.message : "Não foi possível salvar. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  };

  const excluir = async () => {
    if (!confirmarExclusao) return;
    setExcluindo(true);
    try {
      await api.deletePaymentMethod(confirmarExclusao);
      setConfirmarExclusao(null);
      avisar("Forma de pagamento excluída.");
      carregarDados();
    } catch (err) {
      setConfirmarExclusao(null);
      avisar(err instanceof Error ? err.message : "Não foi possível excluir. Tente de novo.", "erro");
    } finally {
      setExcluindo(false);
    }
  };

  const cards = useMemo(() => methods.filter((m) => m.isCard), [methods]);
  const nonCards = useMemo(() => methods.filter((m) => !m.isCard), [methods]);

  return (
    <div>
      <CabecalhoConteudo
        titulo="Formas de pagamento"
        subtitulo="Os cartões e contas que você usa para pagar"
        acaoDireita={
          podeEditar ? (
            <button
              type="button"
              className="btn btn-primario"
              onClick={abrirNovo}
            >
              <Plus className="w-4 h-4" />
              Nova forma de pagamento
            </button>
          ) : null
        }
      />

      {falhouCarregar ? <ErroCarregar oQue="as formas de pagamento" aoTentarDeNovo={carregarDados} /> : null}

      <div className="mb-8">
        <h2 className="text-sm font-semibold mb-4 flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-muted-foreground" />
          Cartões de crédito
        </h2>
        {cards.length === 0 ? (
          <div className="surface-card-sm p-4 text-sm text-muted-foreground">Nenhum cartão cadastrado. Se você usa cartão de crédito, cadastre para ligar cada compra a ele.</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {cards.map((card) => (
              <div
                key={card.id}
                className="relative surface-card p-5 overflow-hidden group"
              >
                {podeEditar ? (
                <div className="absolute top-2 right-2 z-10 flex gap-1">
                  <button
                    type="button"
                    onClick={() => abrirEditar(card)}
                    className="w-10 h-10 flex items-center justify-center rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground transition-smooth focus-ring"
                    aria-label={`Editar ${card.name}`}
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmarExclusao(card.id)}
                    className="w-10 h-10 flex items-center justify-center rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-smooth focus-ring"
                    aria-label={`Excluir ${card.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                ) : null}

                <div className="flex flex-col justify-between h-full gap-6">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">{rotuloTipo("credit_card")}</p>
                    <p className="font-display text-lg font-semibold mt-1 text-foreground pr-20">{card.name}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">
                      A fatura fecha {card.closingDay ? `no dia ${card.closingDay}` : "(dia não informado)"} e vence{" "}
                      {card.dueDay ? `no dia ${card.dueDay}` : "(dia não informado)"}.
                    </p>
                    <p className="text-xs text-muted-foreground">Pago no mês: {card.paidInMonth ? "Sim" : "Não"}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <h2 className="text-sm font-semibold mb-4 flex items-center gap-2">
          <Wallet className="w-4 h-4 text-muted-foreground" />
          Contas, dinheiro e outros
        </h2>
        {nonCards.length === 0 && cards.length === 0 && !falhouCarregar ? (
          <div className="surface-card">
            <EstadoVazio
              titulo="Nenhuma forma de pagamento ainda"
              texto="Cadastre como você paga: dinheiro, Pix, débito ou cartão. Assim cada lançamento sabe de onde saiu."
              acao={
                podeEditar ? (
                  <button type="button" className="btn btn-primario" onClick={abrirNovo}>
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Nova forma de pagamento
                  </button>
                ) : undefined
              }
            />
          </div>
        ) : nonCards.length === 0 ? (
          <div className="surface-card-sm p-4 text-sm text-muted-foreground">Nenhuma conta cadastrada.</div>
        ) : (
          <div className="surface-card overflow-hidden">
            {nonCards.map((method, i) => {
              const Icone = iconeMetodo(method);
              return (
                <div
                  key={method.id}
                  className="flex items-center justify-between px-5 py-4 group hover:bg-muted/30 transition-smooth border-b border-border last:border-b-0"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                      <Icone className="w-4 h-4 text-muted-foreground" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{method.name}</p>
                      <p className="text-xs text-muted-foreground truncate">{rotuloTipo(method.type)}</p>
                    </div>
                  </div>
                  {podeEditar ? (
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => abrirEditar(method)}
                      className="w-10 h-10 flex items-center justify-center rounded-md hover:bg-secondary text-muted-foreground transition-smooth focus-ring"
                      aria-label={`Editar ${method.name}`}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmarExclusao(method.id)}
                      className="w-10 h-10 flex items-center justify-center rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-smooth focus-ring"
                      aria-label={`Excluir ${method.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {modalAberto ? (
        <Modal fecharAoClicarFora={false} aoFechar={() => setModalAberto(false)} rotulo={editando ? "Editar forma de pagamento" : "Nova forma de pagamento"} largura="max-w-[560px]">
          <div className="p-0">
            <div className="px-6 pt-6 pb-0">
              <h3 className="text-lg font-semibold">{editando ? "Editar forma de pagamento" : "Nova forma de pagamento"}</h3>
            </div>
            <form onSubmit={salvar} className="px-6 py-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="sm:col-span-2">
                  <span className="block text-xs font-medium text-muted-foreground mb-1">Nome</span>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                    className="campo"
                  />
                </label>

                <label className="sm:col-span-2">
                  <span className="block text-xs font-medium text-muted-foreground mb-1">Tipo</span>
                  <select
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value })}
                    className="campo"
                  >
                    <option value="cash">Dinheiro</option>
                    <option value="transfer">Transferência</option>
                    <option value="debit">Débito</option>
                    <option value="credit_card">Cartão de crédito</option>
                    <option value="other">Outro</option>
                  </select>
                </label>

                {form.type === "credit_card" ? (
                  <>
                    <label>
                      <span className="block text-xs font-medium text-muted-foreground mb-1">Dia em que a fatura fecha</span>
                      <input
                        type="number"
                        min="1"
                        max="31"
                        value={form.closingDay}
                        onChange={(e) => setForm({ ...form, closingDay: e.target.value })}
                        className="campo tabular-nums"
                      />
                    </label>
                    <label>
                      <span className="block text-xs font-medium text-muted-foreground mb-1">Dia em que a fatura vence</span>
                      <input
                        type="number"
                        min="1"
                        max="31"
                        value={form.dueDay}
                        onChange={(e) => setForm({ ...form, dueDay: e.target.value })}
                        className="campo tabular-nums"
                      />
                    </label>
                  </>
                ) : null}

                <label className="sm:col-span-2 flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.paidInMonth}
                    onChange={(e) => setForm({ ...form, paidInMonth: e.target.checked })}
                  />
                  <span>Pago no mês</span>
                </label>
              </div>

              {erroForm ? (
                <p role="alert" className="mt-4 text-sm font-medium text-destructive">
                  {erroForm}
                </p>
              ) : null}

              <div className="flex items-center justify-end gap-2 mt-6">
                <button
                  type="button"
                  onClick={() => setModalAberto(false)}
                  className="btn btn-secundario"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={salvando}
                  className="btn btn-primario"
                >
                  {salvando ? "Salvando..." : "Salvar"}
                </button>
              </div>
            </form>
          </div>
        </Modal>
      ) : null}

      <ModalConfirmacao
        aberto={confirmarExclusao !== null}
        titulo="Excluir forma de pagamento"
        mensagem={`Excluir "${methods.find((m) => m.id === confirmarExclusao)?.name ?? "esta forma de pagamento"}"? Não dá para desfazer.`}
        aoConfirmar={excluir}
        aoCancelar={() => setConfirmarExclusao(null)}
        confirmando={excluindo}
      />
    </div>
  );
}
