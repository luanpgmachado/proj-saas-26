import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import {
  GRUPO_ADMINISTRADOR,
  PERMISSAO_GERIR_ACESSOS,
  RECURSOS_FINANCEIROS,
  normalizarPermissoes,
} from "@shared/permissoes";
import { AbasAcessos } from "./AbasAcessos";
import ModalConfirmacao from "../../components/ModalConfirmacao";
import { Botao } from "../../components/Botao";
import { Campo } from "../../components/Campo";
import { Selo } from "../../components/Selo";
import { useAuth } from "../../context/AuthContext";
import { api, type GrupoDeAcesso } from "../../lib/api";
import { ROTULO_RECURSO, mensagemDeErro } from "../../lib/permissoes-ui";
import { plural } from "../../lib/formato";

// `null` = nenhum formulario aberto; "novo" = criando; numero = editando aquele grupo.
type Selecao = null | "novo" | number;

export default function AcessosGrupos() {
  const [grupos, setGrupos] = useState<GrupoDeAcesso[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [selecao, setSelecao] = useState<Selecao>(null);
  const [paraExcluir, setParaExcluir] = useState<GrupoDeAcesso | null>(null);
  const [excluindo, setExcluindo] = useState(false);

  const carregar = async () => {
    setCarregando(true);
    try {
      setGrupos(await api.getGroups());
    } catch (err) {
      setErro(mensagemDeErro(err, "Não deu para carregar os grupos."));
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    void carregar();
  }, []);

  const grupoSelecionado = typeof selecao === "number" ? grupos.find((g) => g.id === selecao) : undefined;

  const excluir = async () => {
    if (!paraExcluir) return;
    setExcluindo(true);
    setErro(null);
    setAviso(null);
    try {
      await api.deleteGroup(paraExcluir.id);
      setGrupos((lista) => lista.filter((g) => g.id !== paraExcluir.id));
      if (selecao === paraExcluir.id) setSelecao(null);
      setAviso(`Grupo ${paraExcluir.name} excluído.`);
    } catch (err) {
      setErro(mensagemDeErro(err, "Não deu para excluir o grupo."));
    } finally {
      setExcluindo(false);
      setParaExcluir(null);
    }
  };

  return (
    <div>
      <AbasAcessos
        acaoDireita={
          <Botao onClick={() => setSelecao("novo")} disabled={carregando}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            Novo grupo
          </Botao>
        }
      />

      {erro ? (
        <p role="alert" className="text-sm text-destructive mb-4">
          {erro}
        </p>
      ) : null}
      {aviso ? (
        <p role="status" className="text-sm text-success mb-4">
          {aviso}
        </p>
      ) : null}

      {/* Formulario inline no topo da lista, sem modal (UX_BLUEPRINT, secao Acessos). */}
      <div className="space-y-6 max-w-3xl">
        {selecao === "novo" || grupoSelecionado ? (
          <FormularioGrupo
            key={selecao === "novo" ? "novo" : grupoSelecionado!.id}
            grupo={grupoSelecionado}
            aoCancelar={() => setSelecao(null)}
            aoSalvar={(salvo, criado) => {
              setGrupos((lista) => (criado ? [...lista, salvo] : lista.map((g) => (g.id === salvo.id ? salvo : g))));
              setSelecao(null);
              setErro(null);
              setAviso(criado ? `Grupo ${salvo.name} criado.` : `Permissões de ${salvo.name} salvas.`);
            }}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            Escolha um grupo para ver e mudar o que ele pode fazer, ou crie um grupo novo.
          </p>
        )}
        <ul className="space-y-2" aria-label="Grupos do workspace">
          {carregando ? (
            <li className="surface-card p-4 text-sm text-muted-foreground">Carregando...</li>
          ) : (
            grupos.map((g) => {
              const selecionado = selecao === g.id;
              const motivoSemExcluir = g.isSystem
                ? "Grupo padrão não pode ser excluído."
                : g.memberCount > 0
                  ? "Tire as pessoas do grupo para poder excluir."
                  : null;
              return (
                <li key={g.id} className={`surface-card p-4 ${selecionado ? "ring-2 ring-primary" : ""}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{g.name}</span>
                    {g.isSystem ? <Selo>Padrão</Selo> : null}
                    <span className="text-xs text-muted-foreground">{plural(g.memberCount, "pessoa", "pessoas")}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-3">
                    <Botao variante="secundario" pequeno onClick={() => setSelecao(g.id)} aria-pressed={selecionado}>
                      Editar permissões
                    </Botao>
                    {motivoSemExcluir ? (
                      <span className="text-xs text-muted-foreground">{motivoSemExcluir}</span>
                    ) : (
                      <Botao variante="perigo" pequeno onClick={() => setParaExcluir(g)}>
                        Excluir
                      </Botao>
                    )}
                  </div>
                </li>
              );
            })
          )}
        </ul>
      </div>

      <ModalConfirmacao
        aberto={paraExcluir !== null}
        titulo="Excluir grupo"
        mensagem={paraExcluir ? `Excluir o grupo ${paraExcluir.name}?` : ""}
        textoConfirmar="Excluir"
        aoConfirmar={excluir}
        aoCancelar={() => setParaExcluir(null)}
        confirmando={excluindo}
      />
    </div>
  );
}

type PropsFormulario = {
  grupo?: GrupoDeAcesso;
  aoCancelar: () => void;
  aoSalvar: (grupo: GrupoDeAcesso, criado: boolean) => void;
};

function FormularioGrupo({ grupo, aoCancelar, aoSalvar }: PropsFormulario) {
  const { usuario } = useAuth();
  const [nome, setNome] = useState(grupo?.name ?? "");
  const [permissoes, setPermissoes] = useState<string[]>(grupo?.permissions ?? []);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const ehAdministrador = Boolean(grupo?.isSystem && grupo.name === GRUPO_ADMINISTRADOR);
  const formRef = useRef<HTMLFormElement>(null);

  // O formulario abre no topo: leva a pessoa ate ele quando clicou num grupo mais abaixo.
  useEffect(() => {
    formRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, []);
  const marcada = (p: string) => permissoes.includes(p);

  const alternar = (p: string, ligar: boolean) => {
    setPermissoes((atual) => {
      if (ligar) return normalizarPermissoes([...atual, p]); // Editar marca Ler junto.
      const semEla = atual.filter((x) => x !== p);
      // Sem Ler nao ha Editar.
      return p.endsWith(".read") ? semEla.filter((x) => x !== p.replace(/\.read$/, ".write")) : semEla;
    });
  };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) {
      setErro("Dê um nome ao grupo.");
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      if (grupo) {
        const dados: { name?: string; permissions?: string[] } = {};
        if (!grupo.isSystem && nome.trim() !== grupo.name) dados.name = nome.trim();
        if (!ehAdministrador) dados.permissions = permissoes;
        aoSalvar(await api.updateGroup(grupo.id, dados), false);
      } else {
        aoSalvar(await api.createGroup({ name: nome.trim(), permissions: permissoes }), true);
      }
    } catch (err) {
      setErro(mensagemDeErro(err, "Não deu para salvar o grupo."));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <form ref={formRef} className="surface-card p-5 space-y-4 scroll-mt-4" onSubmit={salvar} aria-label={grupo ? `Grupo ${grupo.name}` : "Novo grupo"}>
      <h3 className="text-base font-semibold">{grupo ? `Grupo ${grupo.name}` : "Novo grupo"}</h3>

      <Campo
        rotulo="Nome"
        value={nome}
        onChange={(e) => setNome(e.target.value)}
        maxLength={100}
        disabled={grupo?.isSystem}
        required
      />
      {grupo?.isSystem ? (
        <p className="text-xs text-muted-foreground -mt-2">Grupo padrão: o nome não muda.</p>
      ) : null}
      {ehAdministrador ? (
        <p className="text-xs text-muted-foreground">
          O Administrador sempre tem todas as permissões, para o workspace nunca ficar sem quem gerencie os acessos.
        </p>
      ) : null}

      <fieldset>
        <legend className="block text-xs font-medium text-muted-foreground mb-2">Permissões</legend>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Permissões por área</caption>
            <thead>
              <tr className="text-xs text-muted-foreground border-b border-input">
                <th scope="col" className="text-left font-medium py-2 pr-3">Área</th>
                <th scope="col" className="text-center font-medium py-2 px-2">Ler</th>
                <th scope="col" className="text-center font-medium py-2 px-2">Editar</th>
              </tr>
            </thead>
            <tbody>
              {RECURSOS_FINANCEIROS.map((r) => {
                const ler = `${r}.read`;
                const editar = `${r}.write`;
                return (
                  <tr key={r} className="border-b border-input last:border-0">
                    <th scope="row" className="text-left font-normal py-2 pr-3">{ROTULO_RECURSO[r]}</th>
                    <td className="text-center py-2 px-2">
                      <input
                        type="checkbox"
                        className="w-4 h-4"
                        aria-label={`Ler ${ROTULO_RECURSO[r]}`}
                        checked={marcada(ler)}
                        onChange={(e) => alternar(ler, e.target.checked)}
                        disabled={ehAdministrador}
                      />
                    </td>
                    <td className="text-center py-2 px-2">
                      <input
                        type="checkbox"
                        className="w-4 h-4"
                        aria-label={`Editar ${ROTULO_RECURSO[r]}`}
                        checked={marcada(editar)}
                        onChange={(e) => alternar(editar, e.target.checked)}
                        disabled={ehAdministrador}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <label className="flex items-start gap-2 text-sm mt-4">
          <input
            type="checkbox"
            className="w-4 h-4 mt-0.5"
            checked={marcada(PERMISSAO_GERIR_ACESSOS)}
            onChange={(e) => alternar(PERMISSAO_GERIR_ACESSOS, e.target.checked)}
            disabled={ehAdministrador}
          />
          <span>
            Gerenciar acessos
            <span className="block text-xs text-muted-foreground">
              Convidar, bloquear e excluir pessoas, mudar grupos e ver a auditoria.
            </span>
          </span>
        </label>
      </fieldset>

      {grupo && usuario && !ehAdministrador && grupo.memberCount > 0 ? (
        <p className="text-xs text-muted-foreground">
          A mudança vale para {plural(grupo.memberCount, "pessoa", "pessoas")} já na próxima ação de cada uma.
        </p>
      ) : null}

      {erro ? (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      ) : null}
      <div className="flex items-center justify-end gap-2">
        <Botao variante="secundario" onClick={aoCancelar}>
          Cancelar
        </Botao>
        <Botao type="submit" disabled={salvando || (ehAdministrador && grupo?.isSystem === true)}>
          {salvando ? "Salvando..." : grupo ? "Salvar" : "Criar grupo"}
        </Botao>
      </div>
    </form>
  );
}
