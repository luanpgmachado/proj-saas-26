import { useEffect, useState, type FormEvent } from "react";
import { useLocation, useSearchParams } from "wouter";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { Link } from "wouter";
import { Logo } from "../components/Logo";
import { Stacky } from "../components/Stacky";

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
      setErroToken("O cadastro é só por convite. Peça para quem administra a sua conta te convidar.");
      return;
    }
    api
      .getInvite(token)
      .then((res) => {
        setEmail(res.email);
        setWorkspaceName(res.workspaceName);
      })
      .catch((err) => setErroToken(err instanceof Error ? err.message : "Este convite não é mais válido. Peça um novo para quem administra a sua conta."));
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
      setErro(err instanceof Error ? err.message : "Não consegui criar a conta. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  };

  if (erroToken) {
    return (
      <main className="min-h-screen w-full flex items-center justify-center bg-background p-safe-4">
        <div className="surface-card w-full max-w-[360px] p-6 text-center">
          <Stacky humor="pensando" className="w-12 h-16 mx-auto mb-3" />
          <p role="alert" className="text-sm text-foreground mb-4">{erroToken}</p>
          <Link href="/" className="text-sm font-medium text-primary hover:underline underline-offset-4 py-2 inline-block">
            Ir para o login
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen w-full flex items-center justify-center bg-background p-safe-4">
      <form onSubmit={aoSubmeter} className="surface-card w-full max-w-[360px] p-6">
        <div className="flex items-center gap-3 mb-4">
          <Logo className="w-9 h-9" />
          <h1 className="font-display text-lg font-semibold">Bem-vindo ao Meu Controle</h1>
        </div>
        <p className="text-sm text-muted-foreground mb-6">
          {email ?? "Validando o seu convite..."}
          {email && workspaceName ? (
            <span className="block mt-1">
              Você foi convidado para <span className="text-foreground font-medium">{workspaceName}</span>. Escolha como quer ser chamado e uma senha.
            </span>
          ) : null}
        </p>

        <label className="block mb-4">
          <span className="block text-xs font-medium text-muted-foreground mb-1">Como você quer ser chamado</span>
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
          <span className="block text-xs font-medium text-muted-foreground mb-1">Escolha uma senha</span>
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
          {enviando ? "Criando..." : "Criar minha conta"}
        </button>
      </form>
    </main>
  );
}
