import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { Logo } from "../components/Logo";
import { Stacky } from "../components/Stacky";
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
      setErro(err instanceof Error ? err.message : "Não consegui entrar. Confira o e-mail e a senha e tente de novo.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <main className="min-h-screen w-full flex items-center justify-center bg-background p-safe-4">
      <form onSubmit={aoSubmeter} className="surface-card w-full max-w-[380px] p-7 border-t-4 border-t-primary">
        <div className="flex items-center gap-3 mb-5">
          <Logo className="w-10 h-10" />
          <h1 className="font-display text-xl font-semibold">Meu Controle</h1>
        </div>
        <div className="flex items-center gap-3 mb-6">
          <Stacky humor="feliz" className="w-10 h-14 shrink-0" />
          <div>
            <p className="text-sm font-medium text-foreground">Que bom te ver por aqui.</p>
            <p className="text-sm text-muted-foreground">Entre para ver como está o mês da casa.</p>
          </div>
        </div>

        <label className="block mb-4">
          <span className="block text-xs font-medium text-muted-foreground mb-1">E-mail</span>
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
          <Link href="/esqueci-senha" className="text-primary font-medium hover:underline underline-offset-4 py-2">
            Esqueci minha senha
          </Link>
          <span className="text-muted-foreground">Acesso somente por convite.</span>
        </div>
      </form>
    </main>
  );
}
