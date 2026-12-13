import { Link, useLocation } from "wouter";
import { CabecalhoConteudo } from "../../components/CabecalhoConteudo";

const ABAS = [
  { href: "/acessos/usuarios", titulo: "Usuários" },
  { href: "/acessos/grupos", titulo: "Grupos e permissões" },
  { href: "/acessos/auditoria", titulo: "Auditoria" },
];

/** Cabecalho da secao Acessos com as abas. Cada aba e uma rota, entao o link e compartilhavel. */
export function AbasAcessos({ acaoDireita }: { acaoDireita?: React.ReactNode }) {
  const [location] = useLocation();
  return (
    <>
      <CabecalhoConteudo
        titulo="Acessos"
        subtitulo="Quem entra neste workspace e o que cada pessoa pode fazer"
        acaoDireita={acaoDireita}
      />
      <nav aria-label="Seções de Acessos" className="mb-6 -mt-2 overflow-x-auto">
        <ul className="flex gap-1 border-b border-input min-w-max">
          {ABAS.map((aba) => {
            const ativa = location === aba.href;
            return (
              <li key={aba.href}>
                <Link
                  href={aba.href}
                  aria-current={ativa ? "page" : undefined}
                  className={[
                    "inline-flex items-center h-10 px-3 text-sm font-medium border-b-2 -mb-px transition-smooth focus-ring rounded-t-md",
                    ativa
                      ? "border-primary text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  ].join(" ")}
                >
                  {aba.titulo}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
