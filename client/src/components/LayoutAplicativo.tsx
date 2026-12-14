import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { Menu } from "lucide-react";
import { Logo } from "./Logo";
import { BarraLateral } from "./BarraLateral";
import { SeletorCompetenciaCompacto } from "./SeletorCompetenciaMensal";

// Telas controladas pela competência mensal (UX_BLUEPRINT): no celular o seletor vai para a barra do topo.
const ROTAS_COM_COMPETENCIA = new Set(["/", "/transactions", "/recurrences"]);

type Props = {
  children: ReactNode;
};

export function LayoutAplicativo({ children }: Props) {
  const [gavetaAberta, setGavetaAberta] = useState(false);
  const [location] = useLocation();
  const botaoMenuRef = useRef<HTMLButtonElement>(null);

  // Fecha a gaveta ao navegar.
  useEffect(() => {
    setGavetaAberta(false);
  }, [location]);

  // Gaveta mobile: foco entra na navegação, fica preso nela, Esc fecha e o foco volta ao botão.
  useEffect(() => {
    if (!gavetaAberta) return;
    const menu = document.getElementById("menu-principal");
    const focaveis = () =>
      Array.from(menu?.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled])") ?? []).filter(
        (el) => el.offsetParent !== null,
      );
    focaveis()[0]?.focus();

    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setGavetaAberta(false);
        return;
      }
      if (e.key !== "Tab") return;
      const itens = focaveis();
      if (itens.length === 0) return;
      const primeiro = itens[0];
      const ultimo = itens[itens.length - 1];
      const ativo = document.activeElement;
      if (e.shiftKey && (ativo === primeiro || !menu?.contains(ativo))) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && (ativo === ultimo || !menu?.contains(ativo))) {
        e.preventDefault();
        primeiro.focus();
      }
    };
    document.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      botaoMenuRef.current?.focus();
    };
  }, [gavetaAberta]);

  return (
    <div className="flex min-h-screen w-full bg-background">
      {/* Primeiro elemento focável da página (antes da sidebar). */}
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:shadow-card-lg focus:border focus:border-border focus-ring"
        href="#conteudo"
      >
        Pular para o conteúdo
      </a>

      <BarraLateral gavetaAberta={gavetaAberta} aoFecharGaveta={() => setGavetaAberta(false)} />

      {gavetaAberta ? (
        <div
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
          onClick={() => setGavetaAberta(false)}
          aria-hidden="true"
        />
      ) : null}

      <main className="flex-1 min-w-0 pr-safe max-md:pl-safe">
        {/* Barra do topo no celular: desce abaixo do notch/status bar (área segura). */}
        <div className="md:hidden sticky top-0 z-20 pt-safe bg-background/95 border-b border-border">
          <div className="flex items-center gap-3 h-14 px-4">
            <button
              ref={botaoMenuRef}
              type="button"
              onClick={() => setGavetaAberta(true)}
              className="w-10 h-10 -ml-2 flex items-center justify-center rounded-md text-foreground hover:bg-secondary focus-ring"
              aria-label="Abrir menu"
              aria-expanded={gavetaAberta}
              aria-controls="menu-principal"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <Logo className="w-7 h-7 shrink-0" />
              <span className="font-semibold text-sm tracking-tight truncate">Finança Familiar</span>
            </div>
            {ROTAS_COM_COMPETENCIA.has(location) ? (
              <div className="ml-auto">
                <SeletorCompetenciaCompacto />
              </div>
            ) : null}
          </div>
        </div>
        <div id="conteudo" tabIndex={-1} className="max-w-6xl mx-auto px-4 sm:px-6 pb-safe-12 outline-none">
          {children}
        </div>
      </main>
    </div>
  );
}
