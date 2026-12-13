import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, setUnauthorizedHandler, type UsuarioLogado } from "../lib/api";

type ValorContexto = {
  usuario: UsuarioLogado | null;
  carregando: boolean;
  entrar: (email: string, senha: string) => Promise<void>;
  entrarComSessaoExistente: (usuario: UsuarioLogado) => void;
  sair: () => Promise<void>;
  /**
   * O usuario tem a permissao? Vem de `permissions` do login ou de /api/auth/me (DEV-443).
   * So decide o que mostrar: o backend e a barreira real.
   */
  pode: (permissao: string) => boolean;
};

const Contexto = createContext<ValorContexto | null>(null);

type Props = {
  children: ReactNode;
};

export function AuthProvider({ children }: Props) {
  const [usuario, setUsuario] = useState<UsuarioLogado | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    setUnauthorizedHandler(() => setUsuario(null));

    api
      .me()
      .then(setUsuario)
      .catch(() => setUsuario(null))
      .finally(() => setCarregando(false));

    return () => setUnauthorizedHandler(null);
  }, []);

  const entrar = async (email: string, senha: string) => {
    const usuarioLogado = await api.login(email, senha);
    setUsuario(usuarioLogado);
  };

  const entrarComSessaoExistente = (usuarioLogado: UsuarioLogado) => {
    setUsuario(usuarioLogado);
  };

  const sair = async () => {
    await api.logout();
    setUsuario(null);
  };

  const pode = useCallback(
    (permissao: string) => Boolean(usuario?.permissions?.includes(permissao)),
    [usuario],
  );

  const valor = useMemo<ValorContexto>(
    () => ({ usuario, carregando, entrar, entrarComSessaoExistente, sair, pode }),
    [usuario, carregando, pode]
  );

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useAuth() {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error("useAuth deve ser usado dentro de AuthProvider.");
  return ctx;
}
