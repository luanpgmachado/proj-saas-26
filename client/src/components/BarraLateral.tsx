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
  X,
} from "lucide-react";
import { Logo } from "./Logo";
import { LinkNavegacao } from "./LinkNavegacao";
import { SeletorCompetenciaMensal } from "./SeletorCompetenciaMensal";
import { useAuth } from "../context/AuthContext";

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
  const { usuario, sair } = useAuth();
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

  const navPrincipal: ItemNav[] = useMemo(
    () => [
      { href: "/", titulo: "Dashboard", Icone: LayoutDashboard },
      { href: "/transactions", titulo: "Lançamentos", Icone: Receipt },
      { href: "/recurrences", titulo: "Recorrências", Icone: Repeat },
      { href: "/annual", titulo: "Panorama Anual", Icone: LineChart },
      { href: "/goals", titulo: "Metas", Icone: Target },
      { href: "/investments", titulo: "Investimentos", Icone: Wallet },
    ],
    []
  );

  const navConfig: ItemNav[] = useMemo(() => {
    const itens: ItemNav[] = [
      { href: "/categories", titulo: "Categorias", Icone: Tags },
      { href: "/payment-methods", titulo: "Métodos de Pagamento", Icone: CreditCard },
    ];
    if (usuario?.isAdmin) {
      itens.push({ href: "/admin/users", titulo: "Usuários", Icone: Users });
    }
    return itens;
  }, [usuario?.isAdmin]);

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
          <span className="font-semibold text-foreground text-sm tracking-tight">Finança Familiar</span>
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
        <div>
          {recolhida ? null : (
            <p className="px-3 mb-2 text-[11px] font-medium uppercase tracking-wider text-sidebar-muted">
              Principal
            </p>
          )}
          <ul className="space-y-0.5">
            {navPrincipal.map((item) => (
              <li key={item.href}>
                <LinkNavegacao href={item.href} titulo={item.titulo} Icone={item.Icone} recolhida={recolhida} />
              </li>
            ))}
          </ul>
        </div>

        <div>
          {recolhida ? null : (
            <p className="px-3 mb-2 text-[11px] font-medium uppercase tracking-wider text-sidebar-muted">
              Configurações
            </p>
          )}
          <ul className="space-y-0.5">
            {navConfig.map((item) => (
              <li key={item.href}>
                <LinkNavegacao href={item.href} titulo={item.titulo} Icone={item.Icone} recolhida={recolhida} />
              </li>
            ))}
          </ul>
        </div>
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
