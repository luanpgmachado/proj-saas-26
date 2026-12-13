import { useEffect, useState } from "react";
import { AbasAcessos } from "./AbasAcessos";
import { Botao } from "../../components/Botao";
import { Tabela, Th } from "../../components/Tabela";
import { api, type EntradaAuditoria } from "../../lib/api";
import { formatarDataHora, mensagemDeErro } from "../../lib/permissoes-ui";

const POR_PAGINA = 50;

const ACOES: Record<string, string> = {
  "user.invited": "Convidou",
  "user.updated": "Alterou usuário",
  "user.blocked": "Bloqueou",
  "user.unblocked": "Desbloqueou",
  "user.password_reset_sent": "Enviou redefinição de senha",
  "user.deleted": "Excluiu usuário",
  "group.created": "Criou grupo",
  "group.updated": "Alterou grupo",
  "group.deleted": "Excluiu grupo",
  "workspace.created": "Criou workspace",
};

/** Texto curto do alvo, so com o que a metadata ja traz (nunca senha, token ou hash). */
function descreverAlvo(e: EntradaAuditoria, nomes: Map<string, string>): string {
  const m = e.metadata ?? {};
  if (typeof m.email === "string") return m.email;
  if (typeof m.name === "string") return m.name;
  if (typeof m.newWorkspaceName === "string") return m.newWorkspaceName;
  // user.updated so guarda as mudancas: o nome vem da lista atual de usuarios.
  if (e.targetType === "user" && e.targetId && nomes.has(e.targetId)) return nomes.get(e.targetId)!;
  return e.targetId ? `#${e.targetId}` : "—";
}

export default function AcessosAuditoria() {
  const [entradas, setEntradas] = useState<EntradaAuditoria[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [temMais, setTemMais] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [nomes, setNomes] = useState<Map<string, string>>(new Map());

  const buscar = async (before?: number) => {
    setCarregando(true);
    setErro(null);
    try {
      const pagina = await api.getAudit({ limit: POR_PAGINA, before });
      setEntradas((atual) => (before ? [...atual, ...pagina] : pagina));
      setTemMais(pagina.length === POR_PAGINA);
    } catch (err) {
      setErro(mensagemDeErro(err, "Não deu para carregar a auditoria."));
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    void buscar();
    api
      .getUsers()
      .then((lista) => setNomes(new Map(lista.map((u) => [String(u.id), u.name]))))
      .catch(() => undefined);
  }, []);

  return (
    <div>
      <AbasAcessos />

      {erro ? (
        <p role="alert" className="text-sm text-destructive mb-4">
          {erro}
        </p>
      ) : null}

      {/* Ate 390px a tabela vira lista. */}
      <ul className="sm:hidden surface-card divide-y divide-input" aria-label="Trilha de auditoria de acessos">
        {entradas.length === 0 && !carregando ? (
          <li className="p-4 text-sm text-muted-foreground">Nada registrado ainda.</li>
        ) : (
          entradas.map((e) => (
            <li key={e.id} className="p-4 text-sm">
              <p className="font-medium">
                {ACOES[e.action] ?? e.action}: <span className="font-normal break-all">{descreverAlvo(e, nomes)}</span>
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {e.actor?.name ?? "Sistema"} · {formatarDataHora(e.createdAt)}
              </p>
            </li>
          ))
        )}
        {carregando ? <li className="p-4 text-sm text-muted-foreground">Carregando...</li> : null}
      </ul>

      <div className="hidden sm:block">
      <Tabela legenda="Trilha de auditoria de acessos">
        <thead>
          <tr className="border-b border-input text-xs uppercase tracking-wider text-muted-foreground">
            <Th>Quando</Th>
            <Th>Quem</Th>
            <Th>Ação</Th>
            <Th>Alvo</Th>
          </tr>
        </thead>
        <tbody>
          {entradas.length === 0 && !carregando ? (
            <tr>
              <td colSpan={4} className="px-5 py-6 text-center text-muted-foreground">
                Nada registrado ainda.
              </td>
            </tr>
          ) : (
            entradas.map((e) => (
              <tr key={e.id} className="border-b border-input last:border-0">
                <td className="px-5 py-3 whitespace-nowrap">{formatarDataHora(e.createdAt)}</td>
                <td className="px-5 py-3">{e.actor?.name ?? "Sistema"}</td>
                <td className="px-5 py-3">{ACOES[e.action] ?? e.action}</td>
                <td className="px-5 py-3 text-muted-foreground">{descreverAlvo(e, nomes)}</td>
              </tr>
            ))
          )}
          {carregando ? (
            <tr>
              <td colSpan={4} className="px-5 py-6 text-center text-muted-foreground">
                Carregando...
              </td>
            </tr>
          ) : null}
        </tbody>
      </Tabela>
      </div>

      {temMais && !carregando ? (
        <div className="flex justify-center mt-4">
          <Botao variante="secundario" onClick={() => buscar(entradas[entradas.length - 1]?.id)}>
            Carregar mais
          </Botao>
        </div>
      ) : null}
    </div>
  );
}
