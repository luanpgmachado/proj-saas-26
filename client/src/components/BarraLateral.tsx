import { useEffect, useMemo, useState } from "react";
import {
  LayoutDashboard,
  Receipt,
  Repeat,
  Tags,
  CreditCard,
  ChevronLeft,
  Wallet,
  Target,
  LineChart,
  LogOut,
  Users,
  ShieldCheck,
  History,
  X,
} from "lucide-react";
import { Logo } from "./Logo";
import { LinkNavegacao } from "./LinkNavegacao";
import { SeletorCompetenciaMensal } from "./SeletorCompetenciaMensal";
import { useAuth } from "../context/AuthContext";
import { PERMISSAO_GERIR_ACESSOS, podeAbrirRota } from "../lib/permissoes-ui";

type ItemNav = {
  href: string;
  titulo: string;
  Icone: any;
};

const CHAVE_RECOLHIDA = "ui.sidebar.recolhida";

type Props = {
  gavetaAberta?: boolean;
  aoFecharGaveta?: () => void;
};

export function BarraLateral({ gavetaAberta = false, aoFecharGaveta }: Props) {
  const { usuario, sair, pode } = useAuth();
  const [recolhidaPref, setRecolhidaPref] = useState(false);
  const [desktop, setDesktop] = useState(() =>
    typeof window === "undefined" ? true : window.matchMedia("(min-width: 768px)").matches,
  );

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const aoMudar = () => setDesktop(mq.matches);
    mq.addEventListener("change", aoMudar);
    return () => mq.removeEventListener("change", aoMudar);
  }, []);

  // Recolher só vale no desktop; na gaveta mobile os rótulos sempre aparecem.
  const recolhida = recolhidaPref && desktop;

  useEffect(() => {
    const valor = localStorage.getItem(CHAVE_RECOLHIDA);
    if (valor === "1") setRecolhidaPref(true);
  }, []);

  const alternar = () => {
    setRecolhidaPref((atual) => {
      const proximo = !atual;
      localStorage.setItem(CHAVE_RECOLHIDA, proximo ? "1" : "0");
      return proximo;
    });
  };

  // Cada item so aparece com a permissao de leitura da tela (DEV-447).
  const navPrincipal: ItemNav[] = useMemo(
    () =>
      [
        { href: "/", titulo: "Dashboard", Icone: LayoutDashboard },
        { href: "/transactions", titulo: "Lançamentos", Icone: Receipt },
        { href: "/recurrences", titulo: "Recorrências", Icone: Repeat },
        { href: "/annual", titulo: "Panorama Anual", Icone: LineChart },
        { href: "/goals", titulo: "Metas", Icone: Target },
        { href: "/investments", titulo: "Investimentos", Icone: Wallet },
      ].filter((item) => podeAbrirRota(item.href, pode)),
    [pode]
  );

  const navConfig: ItemNav[] = useMemo(
    () =>
      [
        { href: "/categories", titulo: "Categorias", Icone: Tags },
        { href: "/payment-methods", titulo: "Métodos de Pagamento", Icone: CreditCard },
      ].filter((item) => podeAbrirRota(item.href, pode)),
    [pode]
  );

  const navAcessos: ItemNav[] = useMemo(
    () =>
      pode(PERMISSAO_GERIR_ACESSOS)
        ? [
            { href: "/acessos/usuarios", titulo: "Usuários", Icone: Users },
            { href: "/acessos/grupos", titulo: "Grupos e permissões", Icone: ShieldCheck },
            { href: "/acessos/auditoria", titulo: "Auditoria", Icone: History },
          ]
        : [],
    [pode]
  );

  const grupos: { titulo: string; itens: ItemNav[] }[] = [
    { titulo: "Principal", itens: navPrincipal },
    { titulo: "Configurações", itens: navConfig },
    { titulo: "Acessos", itens: navAcessos },
  ].filter((g) => g.itens.length > 0);

  return (
    <aside
      id="menu-principal"
      className={[
        "flex flex-col bg-sidebar h-screen overflow-x-hidden shrink-0 pt-safe pb-safe pl-safe",
        // Mobile: gaveta fora da tela; desktop: sticky ao lado do conteúdo.
        "fixed inset-y-0 left-0 z-40 w-60 transition-transform md:sticky md:top-0 md:translate-x-0 md:z-auto md:transition-smooth",
        gavetaAberta ? "translate-x-0" : "-translate-x-full max-md:invisible",
        recolhida ? "md:w-16" : "md:w-60",
      ].join(" ")}
      aria-label="Menu principal"
    >
      <div className="flex items-center gap-3 px-4 h-16 shrink-0">
        <Logo />
        {recolhida ? null : (
          <span className="flex flex-col min-w-0">
            <span className="font-semibold text-foreground text-sm tracking-tight">Finança Familiar</span>
            {usuario?.workspace ? (
              <span className="text-xs text-sidebar-muted truncate" title={usuario.workspace.name}>
                {usuario.workspace.name}
              </span>
            ) : null}
          </span>
        )}
        <button
          type="button"
          onClick={() => aoFecharGaveta?.()}
          className="ml-auto md:hidden w-10 h-10 flex items-center justify-center rounded-md text-muted-foreground hover:bg-secondary focus-ring"
          aria-label="Fechar menu"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={alternar}
          className={[
            "ml-auto hidden md:flex items-center justify-center transition-smooth focus-ring shadow-card-sm border",
            recolhida
              ? "w-10 h-10 rounded-xl bg-primary/10 border-primary/30 text-primary hover:bg-primary/15"
              : "w-9 h-9 rounded-md bg-surface border-input text-muted-foreground hover:text-foreground hover:bg-secondary",
          ].join(" ")}
          aria-label={recolhida ? "Expandir menu lateral" : "Recolher menu lateral"}
          aria-expanded={!recolhida}
        >
          <ChevronLeft
            className={[
              "transition-smooth",
              recolhida ? "w-4.5 h-4.5 rotate-180" : "w-4 h-4",
            ].join(" ")}
          />
        </button>
      </div>

      <nav className="flex-1 px-2 py-4 space-y-6 overflow-y-auto">
        {grupos.map((grupo) => (
          <div key={grupo.titulo}>
            {recolhida ? null : (
              <p className="px-3 mb-2 text-[11px] font-medium uppercase tracking-wider text-sidebar-muted">
                {grupo.titulo}
              </p>
            )}
            <ul className="space-y-0.5">
              {grupo.itens.map((item) => (
                <li key={item.href}>
                  <LinkNavegacao href={item.href} titulo={item.titulo} Icone={item.Icone} recolhida={recolhida} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <footer className="px-2 pb-3 flex flex-col gap-2">
        <div
          className={[
            "flex items-center gap-2 px-2 h-9",
            recolhida ? "justify-center" : "justify-between",
          ].join(" ")}
        >
          {recolhida ? null : (
            <span
              className="text-xs text-sidebar-muted truncate"
              title={usuario?.email}
            >
              {usuario?.name}
            </span>
          )}
          <button
            type="button"
            onClick={() => sair()}
            className="w-8 h-8 shrink-0 flex items-center justify-center rounded-md text-sidebar-muted hover:text-foreground hover:bg-secondary transition-smooth focus-ring"
            aria-label="Sair"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
        <div className="flex justify-center" aria-label="Competência mensal">
          <SeletorCompetenciaMensal recolhida={recolhida} />
        </div>
      </footer>
    </aside>
  );
}
