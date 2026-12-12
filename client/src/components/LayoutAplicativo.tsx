import { useEffect, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { Menu } from "lucide-react";
import { Logo } from "./Logo";
import { BarraLateral } from "./BarraLateral";

type Props = {
  children: ReactNode;
};

export function LayoutAplicativo({ children }: Props) {
  const [gavetaAberta, setGavetaAberta] = useState(false);
  const [location] = useLocation();

  // Fecha a gaveta ao navegar.
  useEffect(() => {
    setGavetaAberta(false);
  }, [location]);

  // Esc fecha a gaveta (mobile).
  useEffect(() => {
    if (!gavetaAberta) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") setGavetaAberta(false);
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [gavetaAberta]);

  return (
    <div className="flex min-h-screen w-full bg-background">
      {/* Primeiro elemento focável da página (antes da sidebar). */}
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:shadow-card focus-ring"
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

      <main className="flex-1 min-w-0">
        <div className="md:hidden sticky top-0 z-20 flex items-center gap-3 h-14 px-4 bg-background/95 border-b border-border">
          <button
            type="button"
            onClick={() => setGavetaAberta(true)}
            className="w-10 h-10 -ml-2 flex items-center justify-center rounded-md text-foreground hover:bg-secondary focus-ring"
            aria-label="Abrir menu"
            aria-expanded={gavetaAberta}
            aria-controls="menu-principal"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>
          <div className="flex items-center gap-2">
            <Logo className="w-7 h-7" />
            <span className="font-semibold text-sm tracking-tight">Finança Familiar</span>
          </div>
        </div>
        <div id="conteudo" tabIndex={-1} className="max-w-6xl mx-auto px-4 sm:px-6 pb-12 outline-none">
          {children}
        </div>
      </main>
    </div>
  );
}
