import { useEffect, useMemo, useState } from "react";
import { Ban, KeyRound, Pencil, RotateCcw, Trash2, UserPlus } from "lucide-react";
import { GRUPO_ADMINISTRADOR, GRUPO_MEMBRO } from "@shared/permissoes";
import { AbasAcessos } from "./AbasAcessos";
import Modal from "../../components/Modal";
import ModalConfirmacao from "../../components/ModalConfirmacao";
import { Botao } from "../../components/Botao";
import { Campo, Select } from "../../components/Campo";
import { Selo } from "../../components/Selo";
import { Tabela, Th } from "../../components/Tabela";
import { useAuth } from "../../context/AuthContext";
import { api, type ConvitePendente, type GrupoDeAcesso, type UsuarioAdmin } from "../../lib/api";
import { formatarDataLocal, mensagemDeErro } from "../../lib/permissoes-ui";

const AVISO_PERDA_DE_ACESSO = "O usuário perde o acesso na hora, em todos os dispositivos.";
const DESTINO_WORKSPACE_NOVO = "novo";

const botaoIcone =
  "w-9 h-9 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-smooth focus-ring disabled:opacity-30 disabled:pointer-events-none";

type Confirmacao = { tipo: "bloquear" | "excluir"; alvo: UsuarioAdmin } | null;

export default function AcessosUsuarios() {
  const { usuario } = useAuth();
  const [usuarios, setUsuarios] = useState<UsuarioAdmin[]>([]);
  const [grupos, setGrupos] = useState<GrupoDeAcesso[]>([]);
  const [convites, setConvites] = useState<ConvitePendente[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const [conviteAberto, setConviteAberto] = useState(false);
  const [editando, setEditando] = useState<UsuarioAdmin | null>(null);
  const [confirmacao, setConfirmacao] = useState<Confirmacao>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState<number | null>(null);

  const nomeDoGrupo = useMemo(() => new Map(grupos.map((g) => [g.id, g.name])), [grupos]);
  const idAdministrador = grupos.find((g) => g.isSystem && g.name === GRUPO_ADMINISTRADOR)?.id;
  const membrosAdministradores = usuarios.filter(
    (u) => idAdministrador !== undefined && u.groupIds.includes(idAdministrador),
  ).length;

  const nomesDosGrupos = (u: UsuarioAdmin) =>
    u.groupIds.length === 0 ? "Sem grupo" : u.groupIds.map((id) => nomeDoGrupo.get(id) ?? `#${id}`).join(", ");

  // Motivo, em texto, de bloquear e excluir estarem desligados (protecoes do backend).
  const motivoSemRemover = (u: UsuarioAdmin): string | null => {
    if (u.id === usuario?.id) return "Você não pode bloquear nem excluir a si mesmo.";
    if (u.isAdmin && !usuario?.isAdmin) return "Só o admin da plataforma bloqueia ou exclui esta conta.";
    if (idAdministrador !== undefined && u.groupIds.includes(idAdministrador) && membrosAdministradores <= 1) {
      return "Último administrador: dê o grupo Administrador a outra pessoa antes.";
    }
    return null;
  };

  const propsAcoes = (u: UsuarioAdmin): PropsAcoes => ({
    alvo: u,
    motivo: motivoSemRemover(u),
    ocupado: ocupado === u.id,
    aoEditar: () => setEditando(u),
    aoBloquear: () => setConfirmacao({ tipo: "bloquear", alvo: u }),
    aoDesbloquear: () => desbloquear(u),
    aoEnviarRedefinicao: () => enviarRedefinicao(u),
    aoExcluir: () => setConfirmacao({ tipo: "excluir", alvo: u }),
  });

  const carregar = async () => {
    setCarregando(true);
    setErro(null);
    try {
      const [listaUsuarios, listaGrupos, listaConvites] = await Promise.all([
        api.getUsers(),
        api.getGroups(),
        api.getInvites(),
      ]);
      setUsuarios(listaUsuarios);
      setGrupos(listaGrupos);
      setConvites(listaConvites);
    } catch (err) {
      setErro(mensagemDeErro(err, "Não deu para carregar os usuários."));
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    void carregar();
  }, []);

  const trocarUsuario = (atualizado: UsuarioAdmin) =>
    setUsuarios((lista) => lista.map((u) => (u.id === atualizado.id ? atualizado : u)));

  const desbloquear = async (alvo: UsuarioAdmin) => {
    setOcupado(alvo.id);
    setErro(null);
    setAviso(null);
    try {
      trocarUsuario(await api.unblockUser(alvo.id));
      setAviso(`${alvo.name} pode entrar de novo.`);
    } catch (err) {
      setErro(mensagemDeErro(err, "Não deu para desbloquear."));
    } finally {
      setOcupado(null);
    }
  };

  const enviarRedefinicao = async (alvo: UsuarioAdmin) => {
    setOcupado(alvo.id);
    setErro(null);
    setAviso(null);
    try {
      await api.sendPasswordReset(alvo.id);
      setAviso(`Link de redefinição de senha enviado para ${alvo.email}. Ele vale por 1 hora.`);
    } catch (err) {
      setErro(mensagemDeErro(err, "Não deu para enviar o link de redefinição."));
    } finally {
      setOcupado(null);
    }
  };

  const confirmar = async () => {
    if (!confirmacao) return;
    const { tipo, alvo } = confirmacao;
    setConfirmando(true);
    setErro(null);
    setAviso(null);
    try {
      if (tipo === "bloquear") {
        trocarUsuario(await api.blockUser(alvo.id));
        setAviso(`${alvo.name} foi bloqueado.`);
      } else {
        await api.deleteUser(alvo.id);
        setUsuarios((lista) => lista.filter((u) => u.id !== alvo.id));
        setAviso(`${alvo.name} foi excluído.`);
      }
      setConfirmacao(null);
    } catch (err) {
      setErro(mensagemDeErro(err, tipo === "bloquear" ? "Não deu para bloquear." : "Não deu para excluir."));
      setConfirmacao(null);
    } finally {
      setConfirmando(false);
    }
  };

  return (
    <div>
      <AbasAcessos
        acaoDireita={
          <Botao onClick={() => setConviteAberto(true)} disabled={carregando}>
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            Convidar usuário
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

      {/* Ate 390px a tabela vira lista (UX_BLUEPRINT, secao Acessos). */}
      <ul className="sm:hidden space-y-3" aria-label="Usuários do workspace">
        {carregando ? (
          <li className="surface-card p-4 text-sm text-muted-foreground">Carregando...</li>
        ) : (
          usuarios.map((u) => (
            <li key={u.id} className="surface-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium truncate">{u.name}</p>
                  <p className="text-sm text-muted-foreground break-all">{u.email}</p>
                </div>
                <Selo tom={u.status === "blocked" ? "perigo" : "sucesso"}>
                  {u.status === "blocked" ? "Bloqueado" : "Ativo"}
                </Selo>
              </div>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Grupos</dt>
                <dd>{nomesDosGrupos(u)}</dd>
                <dt className="text-muted-foreground">Posse</dt>
                <dd>{u.role === "owner" ? "Dono" : "Membro"}</dd>
                <dt className="text-muted-foreground">Último acesso</dt>
                <dd>{formatarDataLocal(u.lastLoginAt)}</dd>
              </dl>
              <div className="mt-3 border-t border-input pt-2">
                <AcoesDoUsuario {...propsAcoes(u)} />
              </div>
            </li>
          ))
        )}
      </ul>

      <div className="hidden sm:block">
      <Tabela legenda="Usuários do workspace">
        <thead>
          <tr className="border-b border-border bg-muted/60 text-xs text-muted-foreground">
            <Th>Nome</Th>
            <Th>E-mail</Th>
            <Th>Grupos</Th>
            <Th>Status</Th>
            <Th>Último acesso</Th>
            <Th alinhar="right" rotuloOculto="Ações" />
          </tr>
        </thead>
        <tbody>
          {carregando ? (
            <tr>
              <td colSpan={6} className="px-5 py-6 text-center text-muted-foreground">
                Carregando...
              </td>
            </tr>
          ) : usuarios.length === 0 ? (
            <tr>
              <td colSpan={6} className="px-5 py-6 text-center text-muted-foreground">
                Nenhum usuário neste workspace.
              </td>
            </tr>
          ) : (
            usuarios.map((u) => {
              const bloqueado = u.status === "blocked";
              return (
                <tr key={u.id} className="border-b border-input last:border-0 align-top">
                  <td className="px-5 py-3 whitespace-nowrap">
                    {u.name}
                    {u.role === "owner" ? <span className="block text-xs text-muted-foreground">Dono</span> : null}
                  </td>
                  <td className="px-5 py-3 text-muted-foreground">{u.email}</td>
                  <td className="px-5 py-3">{nomesDosGrupos(u)}</td>
                  <td className="px-5 py-3">
                    <Selo tom={bloqueado ? "perigo" : "sucesso"}>{bloqueado ? "Bloqueado" : "Ativo"}</Selo>
                  </td>
                  <td className="px-5 py-3 whitespace-nowrap">{formatarDataLocal(u.lastLoginAt)}</td>
                  <td className="px-5 py-3">
                    <AcoesDoUsuario {...propsAcoes(u)} />
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </Tabela>
      </div>

      <section className="mt-8" aria-labelledby="titulo-convites">
        <h3 id="titulo-convites" className="text-sm font-semibold mb-3">
          Convites pendentes
        </h3>
        {carregando ? null : convites.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum convite esperando resposta.</p>
        ) : (
          <ul className="surface-card divide-y divide-input" aria-label="Convites pendentes">
            {convites.map((c) => (
              <li key={`${c.email}-${c.createdAt}`} className="px-5 py-3 text-sm flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-medium break-all">{c.email}</span>
                <span className="text-muted-foreground">
                  Grupo: {c.groupId === null ? GRUPO_MEMBRO : nomeDoGrupo.get(c.groupId) ?? GRUPO_MEMBRO}
                </span>
                <span className="text-muted-foreground">Expira em {formatarDataLocal(c.expiresAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {conviteAberto ? (
        <ModalConvite
          grupos={grupos}
          podeCriarWorkspace={Boolean(usuario?.isAdmin)}
          aoFechar={() => setConviteAberto(false)}
          aoConvidar={(mensagem) => {
            setConviteAberto(false);
            setErro(null);
            setAviso(mensagem);
            api.getInvites().then(setConvites).catch(() => undefined);
          }}
        />
      ) : null}

      {editando ? (
        <ModalEdicao
          alvo={editando}
          grupos={grupos}
          souEu={editando.id === usuario?.id}
          souAdminDaPlataforma={Boolean(usuario?.isAdmin)}
          aoFechar={() => setEditando(null)}
          aoSalvar={(atualizado) => {
            trocarUsuario(atualizado);
            setEditando(null);
            setErro(null);
            setAviso(`Alterações de ${atualizado.name} salvas.`);
            api.getGroups().then(setGrupos).catch(() => undefined);
          }}
        />
      ) : null}

      <ModalConfirmacao
        aberto={confirmacao !== null}
        titulo={confirmacao?.tipo === "excluir" ? "Excluir usuário" : "Bloquear usuário"}
        mensagem={
          confirmacao
            ? `${confirmacao.tipo === "excluir" ? "Excluir" : "Bloquear"} ${confirmacao.alvo.name} (${confirmacao.alvo.email})? ${AVISO_PERDA_DE_ACESSO}`
            : ""
        }
        textoConfirmar={confirmacao?.tipo === "excluir" ? "Excluir" : "Bloquear"}
        aoConfirmar={confirmar}
        aoCancelar={() => setConfirmacao(null)}
        confirmando={confirmando}
      />
    </div>
  );
}

type PropsConvite = {
  grupos: GrupoDeAcesso[];
  podeCriarWorkspace: boolean;
  aoFechar: () => void;
  aoConvidar: (mensagem: string) => void;
};

function ModalConvite({ grupos, podeCriarWorkspace, aoFechar, aoConvidar }: PropsConvite) {
  const membro = grupos.find((g) => g.isSystem && g.name === GRUPO_MEMBRO);
  const [email, setEmail] = useState("");
  const [destino, setDestino] = useState<string>(membro ? String(membro.id) : grupos[0] ? String(grupos[0].id) : "");
  const [nomeWorkspace, setNomeWorkspace] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const workspaceNovo = destino === DESTINO_WORKSPACE_NOVO;
  const podeEnviar = email.trim() !== "" && destino !== "" && (!workspaceNovo || nomeWorkspace.trim() !== "");

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!podeEnviar) return;
    setEnviando(true);
    setErro(null);
    const emailNormalizado = email.trim().toLowerCase();
    try {
      await api.createInvite(
        workspaceNovo
          ? { email: emailNormalizado, newWorkspaceName: nomeWorkspace.trim() }
          : { email: emailNormalizado, groupId: Number(destino) },
      );
      aoConvidar(
        workspaceNovo
          ? `Convite enviado para ${emailNormalizado}. O workspace "${nomeWorkspace.trim()}" nasce quando a pessoa criar a conta.`
          : `Convite enviado para ${emailNormalizado}. Ele vale por 7 dias.`,
      );
    } catch (err) {
      setErro(mensagemDeErro(err, "Não deu para enviar o convite."));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal fecharAoClicarFora={false} aoFechar={aoFechar} rotulo="Convidar usuário" largura="max-w-[440px]">
      <form className="p-6 space-y-4" onSubmit={enviar}>
        <h3 className="text-lg font-semibold">Convidar usuário</h3>
        <Campo
          rotulo="E-mail"
          type="email"
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="email@exemplo.com"
          required
        />
        <Select rotulo="Grupo" value={destino} onChange={(e) => setDestino(e.target.value)}>
          {grupos.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
          {podeCriarWorkspace ? <option value={DESTINO_WORKSPACE_NOVO}>Novo workspace (outra família)</option> : null}
        </Select>
        {workspaceNovo ? (
          <>
            <Campo
              rotulo="Nome do workspace novo"
              value={nomeWorkspace}
              onChange={(e) => setNomeWorkspace(e.target.value)}
              maxLength={255}
              required
            />
            <p className="text-xs text-muted-foreground">
              A pessoa vira dona de um workspace separado, sem ver os dados deste.
            </p>
          </>
        ) : null}
        {erro ? (
          <p role="alert" className="text-sm text-destructive">
            {erro}
          </p>
        ) : null}
        <div className="flex items-center justify-end gap-2 pt-2">
          <Botao variante="secundario" onClick={aoFechar}>
            Cancelar
          </Botao>
          <Botao type="submit" disabled={!podeEnviar || enviando}>
            {enviando ? "Enviando..." : "Enviar convite"}
          </Botao>
        </div>
      </form>
    </Modal>
  );
}

type PropsEdicao = {
  alvo: UsuarioAdmin;
  grupos: GrupoDeAcesso[];
  souEu: boolean;
  souAdminDaPlataforma: boolean;
  aoFechar: () => void;
  aoSalvar: (atualizado: UsuarioAdmin) => void;
};

function ModalEdicao({ alvo, grupos, souEu, souAdminDaPlataforma, aoFechar, aoSalvar }: PropsEdicao) {
  const [nome, setNome] = useState(alvo.name);
  const [email, setEmail] = useState(alvo.email);
  const [gruposMarcados, setGruposMarcados] = useState<number[]>(alvo.groupIds);
  const [role, setRole] = useState(alvo.role);
  const [isAdmin, setIsAdmin] = useState(alvo.isAdmin);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const administrador = grupos.find((g) => g.isSystem && g.name === GRUPO_ADMINISTRADOR);
  const travarAdministrador = souEu && administrador !== undefined && alvo.groupIds.includes(administrador.id);
  // O email da conta de um admin da plataforma so e trocado por outro admin da plataforma.
  const travarEmail = alvo.isAdmin && !souAdminDaPlataforma;

  const alternarGrupo = (id: number, marcado: boolean) =>
    setGruposMarcados((atual) => (marcado ? [...atual, id] : atual.filter((g) => g !== id)));

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (gruposMarcados.length === 0) {
      setErro("Escolha ao menos um grupo.");
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      const dados: Parameters<typeof api.updateUser>[1] = {
        name: nome.trim(),
        groupIds: gruposMarcados,
      };
      const emailNormalizado = email.trim().toLowerCase();
      if (emailNormalizado !== alvo.email) dados.email = emailNormalizado;
      if (role !== alvo.role) dados.role = role;
      if (souAdminDaPlataforma && isAdmin !== alvo.isAdmin) dados.isAdmin = isAdmin;
      aoSalvar(await api.updateUser(alvo.id, dados));
    } catch (err) {
      setErro(mensagemDeErro(err, "Não deu para salvar."));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal fecharAoClicarFora={false} aoFechar={aoFechar} rotulo={`Editar ${alvo.name}`} largura="max-w-[460px]">
      <form className="p-6 space-y-4" onSubmit={salvar}>
        <h3 className="text-lg font-semibold">Editar {alvo.name}</h3>
        <Campo rotulo="Nome" value={nome} onChange={(e) => setNome(e.target.value)} required />
        <Campo
          rotulo="E-mail"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          disabled={travarEmail}
          aria-describedby={travarEmail ? "aviso-email-admin" : undefined}
        />
        {travarEmail ? (
          <p id="aviso-email-admin" className="text-xs text-muted-foreground -mt-2">
            Só o admin da plataforma troca o e-mail desta conta.
          </p>
        ) : null}

        <fieldset>
          <legend className="block text-xs font-medium text-muted-foreground mb-2">Grupos</legend>
          <div className="space-y-2">
            {grupos.map((g) => {
              const travado = travarAdministrador && g.id === administrador?.id;
              return (
                <label key={g.id} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={gruposMarcados.includes(g.id)}
                    onChange={(e) => alternarGrupo(g.id, e.target.checked)}
                    disabled={travado}
                  />
                  <span>
                    {g.name}
                    {travado ? (
                      <span className="block text-xs text-muted-foreground">
                        Você não pode tirar a si mesmo do grupo Administrador.
                      </span>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <Select
          rotulo="Posse do workspace"
          value={role}
          onChange={(e) => setRole(e.target.value as UsuarioAdmin["role"])}
        >
          <option value="member">Membro</option>
          <option value="owner">Dono</option>
        </Select>

        {souAdminDaPlataforma ? (
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={isAdmin}
              onChange={(e) => setIsAdmin(e.target.checked)}
              disabled={souEu && alvo.isAdmin}
            />
            <span>
              Admin da plataforma (pode convidar outras famílias)
              {souEu && alvo.isAdmin ? (
                <span className="block text-xs text-muted-foreground">
                  Você não pode remover seu próprio acesso de admin.
                </span>
              ) : null}
            </span>
          </label>
        ) : null}

        {erro ? (
          <p role="alert" className="text-sm text-destructive">
            {erro}
          </p>
        ) : null}
        <div className="flex items-center justify-end gap-2 pt-2">
          <Botao variante="secundario" onClick={aoFechar}>
            Cancelar
          </Botao>
          <Botao type="submit" disabled={salvando}>
            {salvando ? "Salvando..." : "Salvar"}
          </Botao>
        </div>
      </form>
    </Modal>
  );
}

type PropsAcoes = {
  alvo: UsuarioAdmin;
  /** Por que bloquear e excluir estao desligados; null quando estao liberados. */
  motivo: string | null;
  ocupado: boolean;
  aoEditar: () => void;
  aoBloquear: () => void;
  aoDesbloquear: () => void;
  aoEnviarRedefinicao: () => void;
  aoExcluir: () => void;
};

function AcoesDoUsuario({ alvo, motivo, ocupado, aoEditar, aoBloquear, aoDesbloquear, aoEnviarRedefinicao, aoExcluir }: PropsAcoes) {
  const bloqueado = alvo.status === "blocked";
  const idMotivo = `motivo-acoes-${alvo.id}`;
  return (
    <div>
      <div className="flex items-center justify-end gap-1">
        <button type="button" className={botaoIcone} onClick={aoEditar} aria-label={`Editar ${alvo.name}`}>
          <Pencil className="w-4 h-4" aria-hidden="true" />
        </button>
        {bloqueado ? (
          <button
            type="button"
            className={botaoIcone}
            onClick={aoDesbloquear}
            disabled={ocupado}
            aria-label={`Desbloquear ${alvo.name}`}
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            className={botaoIcone}
            onClick={aoBloquear}
            disabled={motivo !== null}
            aria-label={`Bloquear ${alvo.name}`}
            aria-describedby={motivo ? idMotivo : undefined}
          >
            <Ban className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          className={botaoIcone}
          onClick={aoEnviarRedefinicao}
          disabled={ocupado}
          aria-label={`Enviar link de redefinição de senha para ${alvo.name}`}
        >
          <KeyRound className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`${botaoIcone} hover:text-destructive`}
          onClick={aoExcluir}
          disabled={motivo !== null}
          aria-label={`Excluir ${alvo.name}`}
          aria-describedby={motivo ? idMotivo : undefined}
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
      {motivo ? (
        <p id={idMotivo} className="text-xs text-muted-foreground text-right mt-1">
          {motivo}
        </p>
      ) : null}
    </div>
  );
}
