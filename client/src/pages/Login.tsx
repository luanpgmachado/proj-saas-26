import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { Logo } from "../components/Logo";
import { useAuth } from "../context/AuthContext";

export default function Login() {
  const { entrar, motivoDaSaida } = useAuth();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  // Se a sessao caiu por bloqueio, o login abre ja com o aviso da API (UX_BLUEPRINT).
  const [erro, setErro] = useState<string | null>(motivoDaSaida);
  const [enviando, setEnviando] = useState(false);

  const aoSubmeter = async (event: FormEvent) => {
    event.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      await entrar(email, senha);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Erro ao entrar");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <main className="min-h-screen w-full flex items-center justify-center bg-background p-safe-4">
      <form onSubmit={aoSubmeter} className="surface-card w-full max-w-[380px] p-7 border-t-4 border-t-primary">
        <div className="flex items-center gap-3 mb-5">
          <Logo className="w-10 h-10" />
          <h1 className="text-xl font-semibold">Finança Familiar</h1>
        </div>
        <p className="text-sm text-foreground mb-1">Suas finanças da casa, mês a mês, em uma planilha clara.</p>
        <p className="text-sm text-muted-foreground mb-6">Entre com sua conta.</p>

        <label className="block mb-4">
          <span className="block text-xs font-medium text-muted-foreground mb-1">Email</span>
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            autoFocus
            className="campo"
          />
        </label>

        <label className="block mb-4">
          <span className="block text-xs font-medium text-muted-foreground mb-1">Senha</span>
          <input
            type="password"
            autoComplete="current-password"
            value={senha}
            onChange={(event) => setSenha(event.target.value)}
            required
            className="campo"
          />
        </label>

        {erro ? <p role="alert" className="text-sm text-destructive mb-4">{erro}</p> : null}

        <button
          type="submit"
          disabled={enviando}
          className="btn btn-primario w-full"
        >
          {enviando ? "Entrando..." : "Entrar"}
        </button>

        <div className="flex items-center justify-between mt-4 text-sm">
          <Link href="/esqueci-senha" className="text-muted-foreground hover:text-foreground">
            Esqueceu a senha?
          </Link>
          <Link href="/criar-conta" className="text-muted-foreground hover:text-foreground">
            Criar conta
          </Link>
        </div>
      </form>
    </main>
  );
}
