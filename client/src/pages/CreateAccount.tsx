import { useEffect, useState, type FormEvent } from "react";
import { useLocation, useSearchParams } from "wouter";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";

export default function CreateAccount() {
  const [params] = useSearchParams();
  const [, navigate] = useLocation();
  const token = params.get("token") ?? "";
  const { entrarComSessaoExistente } = useAuth();

  const [email, setEmail] = useState<string | null>(null);
  const [workspaceName, setWorkspaceName] = useState<string | null>(null);
  const [erroToken, setErroToken] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!token) {
      setErroToken("Cadastro só por convite. Peça pro admin te convidar.");
      return;
    }
    api
      .getInvite(token)
      .then((res) => {
        setEmail(res.email);
        setWorkspaceName(res.workspaceName);
      })
      .catch((err) => setErroToken(err instanceof Error ? err.message : "Convite inválido ou expirado"));
  }, [token]);

  const aoSubmeter = async (event: FormEvent) => {
    event.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      const usuario = await api.redeemInvite(token, nome, senha);
      entrarComSessaoExistente(usuario);
      navigate("/");
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Erro ao criar conta");
    } finally {
      setEnviando(false);
    }
  };

  if (erroToken) {
    return (
      <main className="min-h-screen w-full flex items-center justify-center bg-background p-safe-4">
        <div className="surface-card w-full max-w-[360px] p-6 text-center">
          <p role="alert" className="text-sm text-destructive">{erroToken}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen w-full flex items-center justify-center bg-background p-safe-4">
      <form onSubmit={aoSubmeter} className="surface-card w-full max-w-[360px] p-6">
        <h1 className="text-lg font-semibold mb-1">Criar conta</h1>
        <p className="text-sm text-muted-foreground mb-6">
          {email ?? "Validando convite..."}
          {email && workspaceName ? (
            <span className="block mt-1">
              Workspace: <span className="text-foreground font-medium">{workspaceName}</span>
            </span>
          ) : null}
        </p>

        <label className="block mb-4">
          <span className="block text-xs font-medium text-muted-foreground mb-1">Nome</span>
          <input
            type="text"
            autoComplete="name"
            value={nome}
            onChange={(event) => setNome(event.target.value)}
            required
            autoFocus
            className="campo"
          />
        </label>

        <label className="block mb-4">
          <span className="block text-xs font-medium text-muted-foreground mb-1">Senha</span>
          <input
            type="password"
            autoComplete="new-password"
            value={senha}
            onChange={(event) => setSenha(event.target.value)}
            required
            className="campo"
          />
        </label>

        {erro ? <p role="alert" className="text-sm text-destructive mb-4">{erro}</p> : null}

        <button
          type="submit"
          disabled={enviando || !email}
          className="btn btn-primario w-full"
        >
          {enviando ? "Criando..." : "Criar conta"}
        </button>
      </form>
    </main>
  );
}
