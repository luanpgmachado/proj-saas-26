import { Link, useLocation } from "wouter";
import type { ComponentType } from "react";

type Props = {
  href: string;
  titulo: string;
  Icone: ComponentType<{ className?: string }>;
  recolhida: boolean;
};

export function LinkNavegacao({ href, titulo, Icone, recolhida }: Props) {
  const [location] = useLocation();
  const ativo = href === "/" ? location === "/" : location === href || location.startsWith(`${href}/`);

  return (
    <Link
      href={href}
      className={[
        // Item ativo: fundo verde médio + régua luminosa à esquerda (UX_BLUEPRINT: fundo leve + linha de acento).
        "relative flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-smooth",
        ativo
          ? "bg-sidebar-accent text-sidebar-accent-foreground before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-full before:bg-sidebar-primary"
          : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
      ].join(" ")}
      aria-current={ativo ? "page" : undefined}
      title={recolhida ? titulo : undefined}
    >
      <Icone className="w-4 h-4 shrink-0" />
      {recolhida ? null : <span>{titulo}</span>}
    </Link>
  );
}

