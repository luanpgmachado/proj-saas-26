import { useEffect, useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { X } from "lucide-react";
import Modal from "./Modal";
import { hojeISO } from "../lib/formato";
import { useAviso } from "../context/AvisoContext";

export type DadosLancamento = {
  description: string;
  amountCents: number;
  type: "entry" | "exit";
  group: "fixed" | "variable" | "installment" | "entry";
  date: string;
  categoryId: number;
  paymentMethodId: number;
};

type TransacaoExistente = {
  id: number;
  description: string;
  amountCents: number;
  type: "entry" | "exit";
  group: "fixed" | "variable" | "installment" | "entry";
  date: string;
  categoryId: number;
  paymentMethodId: number;
};

type ModalLancamentoProps = {
  aberto: boolean;
  aoFechar: () => void;
  aoSalvar: (dados: DadosLancamento) => Promise<void>;
  transacaoInicial?: TransacaoExistente | null;
};

const formatarMoeda = (centavos: number) => {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(centavos / 100);
};

export default function ModalLancamento({ aberto, aoFechar, aoSalvar, transacaoInicial }: ModalLancamentoProps) {
  const [descricao, setDescricao] = useState("");
  const [valorCentavos, setValorCentavos] = useState(0);
  const [tipo, setTipo] = useState<"entry" | "exit">("exit");
  const [grupo, setGrupo] = useState<"fixed" | "variable" | "installment" | "entry">("fixed");
  const [data, setData] = useState(hojeISO);
  const [categoriaId, setCategoriaId] = useState("");
  const [metodoPagamentoId, setMetodoPagamentoId] = useState("");
  const [categorias, setCategorias] = useState<any[]>([]);
  const [metodosPagamento, setMetodosPagamento] = useState<any[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const { avisar } = useAviso();

  useEffect(() => {
    if (!aberto) return;
    if (transacaoInicial) {
      setDescricao(transacaoInicial.description);
      setValorCentavos(transacaoInicial.amountCents);
      setTipo(transacaoInicial.type);
      setGrupo(transacaoInicial.group);
      setData(transacaoInicial.date);
      setCategoriaId(String(transacaoInicial.categoryId));
      setMetodoPagamentoId(String(transacaoInicial.paymentMethodId));
    } else {
      setDescricao("");
      setValorCentavos(0);
      setTipo("exit");
      setGrupo("fixed");
      setData(hojeISO());
      setCategoriaId("");
      setMetodoPagamentoId("");
    }
    setErro("");
  }, [aberto, transacaoInicial]);

  useEffect(() => {
    if (!aberto) return;
    api.getCategories().then(setCategorias).catch(() => setErro("Não consegui carregar as categorias. Feche e abra de novo."));
    api.getPaymentMethods().then(setMetodosPagamento).catch(() => setErro("Não consegui carregar as formas de pagamento. Feche e abra de novo."));
  }, [aberto]);

  if (!aberto) return null;

  const textoValor = valorCentavos > 0 ? formatarMoeda(valorCentavos) : "";
  const podeSalvar = !!(
    descricao.trim().length > 0 &&
    valorCentavos > 0 &&
    data &&
    categoriaId &&
    metodoPagamentoId
  );

  const aoAlterarValor = (valor: string) => {
    const somenteDigitos = valor.replace(/\D/g, "");
    const centavos = somenteDigitos ? parseInt(somenteDigitos, 10) : 0;
    setValorCentavos(centavos);
  };

  const aoAlterarTipo = (novoTipo: "entry" | "exit") => {
    setTipo(novoTipo);
    if (novoTipo === "entry") {
      setGrupo("entry");
      return;
    }
    if (grupo === "entry") {
      setGrupo("fixed");
    }
  };

  const aoSalvarFormulario = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!podeSalvar) {
      // Diz exatamente o que falta, em vez de deixar o botão sem resposta.
      const faltando = [
        descricao.trim() ? null : "descrição",
        valorCentavos > 0 ? null : "valor",
        data ? null : "data",
        categoriaId ? null : "categoria",
        metodoPagamentoId ? null : "forma de pagamento",
      ].filter(Boolean);
      setErro(`Falta preencher: ${faltando.join(", ")}.`);
      return;
    }
    setSalvando(true);
    setErro("");
    try {
      await aoSalvar({
        description: descricao.trim(),
        amountCents: valorCentavos,
        type: tipo,
        group: grupo,
        date: data,
        categoryId: Number(categoriaId),
        paymentMethodId: Number(metodoPagamentoId),
      });
      avisar(modoEdicao ? "Lançamento atualizado." : "Lançamento salvo.");
      aoFechar();
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Não foi possível salvar o lançamento. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  };

  const gruposDisponiveis = tipo === "entry"
    ? [{ value: "entry", label: "Entrada" }]
    : [
      { value: "fixed", label: "Fixo: o mesmo valor todo mês" },
      { value: "variable", label: "Variável: muda de mês a mês" },
      { value: "installment", label: "Parcelado: termina depois de algumas vezes" },
    ];

  const modoEdicao = !!transacaoInicial;

  return (
    // Clicar fora não fecha: quem está digitando não perde o que já preencheu.
    <Modal aoFechar={aoFechar} rotulo={modoEdicao ? "Editar lançamento" : "Novo lançamento"} largura="max-w-[600px]" fecharAoClicarFora={false}>
      <div>
        <div className="px-6 pt-6 pb-0 flex items-center justify-between gap-4">
          <h3 className="text-lg font-semibold">{modoEdicao ? "Editar lançamento" : "Novo lançamento"}</h3>
          <button
            type="button"
            onClick={aoFechar}
            className="p-2 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground transition-smooth focus-ring"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={aoSalvarFormulario} className="px-6 py-5">
          <fieldset className="mb-4">
            <legend className="block text-xs font-medium text-muted-foreground mb-1">O que é?</legend>
            <div className="grid grid-cols-2 gap-2">
              {([
                { valor: "exit", texto: "Saída (paguei ou vou pagar)" },
                { valor: "entry", texto: "Entrada (recebi ou vou receber)" },
              ] as const).map((opcao) => (
                <label key={opcao.valor} className="relative cursor-pointer">
                  <input
                    type="radio"
                    name="tipo-lancamento"
                    value={opcao.valor}
                    checked={tipo === opcao.valor}
                    onChange={() => aoAlterarTipo(opcao.valor)}
                    className="peer sr-only"
                  />
                  <span className="flex min-h-[44px] items-center justify-center rounded-md border border-input bg-surface px-3 py-2 text-center text-sm font-medium text-muted-foreground transition-smooth peer-checked:border-primary peer-checked:bg-accent peer-checked:text-accent-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background">
                    {opcao.texto}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="sm:col-span-2">
              <span className="block text-xs font-medium text-muted-foreground mb-1">Descrição</span>
              <input
                type="text"
                value={descricao}
                onChange={(event) => setDescricao(event.target.value)}
                placeholder="Ex: Supermercado, Aluguel, Freelance..."
                className="campo"
              />
            </label>

            <label>
              <span className="block text-xs font-medium text-muted-foreground mb-1">Valor (R$)</span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="R$ 0,00"
                value={textoValor}
                onChange={(event) => aoAlterarValor(event.target.value)}
                className="campo tabular-nums"
              />
            </label>

            <label>
              <span className="block text-xs font-medium text-muted-foreground mb-1">Data</span>
              <input
                type="date"
                value={data}
                onChange={(event) => setData(event.target.value)}
                className="campo tabular-nums"
              />
            </label>

            <label>
              <span className="block text-xs font-medium text-muted-foreground mb-1">Categoria</span>
              <select
                value={categoriaId}
                onChange={(event) => setCategoriaId(event.target.value)}
                className="campo"
              >
                <option value="">Selecione</option>
                {categorias.map((categoria) => (
                  <option key={categoria.id} value={categoria.id}>
                    {categoria.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span className="block text-xs font-medium text-muted-foreground mb-1">Forma de pagamento</span>
              <select
                value={metodoPagamentoId}
                onChange={(event) => setMetodoPagamentoId(event.target.value)}
                className="campo"
              >
                <option value="">Selecione</option>
                {metodosPagamento.map((metodo) => (
                  <option key={metodo.id} value={metodo.id}>
                    {metodo.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="sm:col-span-2">
              <span className="block text-xs font-medium text-muted-foreground mb-1">Como se repete?</span>
              <select
                value={grupo}
                onChange={(event) => setGrupo(event.target.value as "fixed" | "variable" | "installment" | "entry")}
                disabled={tipo === "entry"}
                className="campo disabled:opacity-60"
              >
                {gruposDisponiveis.map((grupoItem) => (
                  <option key={grupoItem.value} value={grupoItem.value}>
                    {grupoItem.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {erro ? (
            <div role="alert" className="mt-4 p-3 rounded-md border border-destructive/30 bg-destructive/10 text-destructive text-sm font-medium">
              {erro}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 mt-6">
            <button
              type="button"
              onClick={aoFechar}
              className="btn btn-secundario"
              disabled={salvando}
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={salvando}
              className="btn btn-primario"
            >
              {salvando ? "Salvando..." : modoEdicao ? "Atualizar" : "Salvar"}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
