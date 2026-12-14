import { Link } from "wouter";

/** Tela aberta pela URL sem a permissao que ela pede (DEV-447). */
export function SemAcesso() {
  return (
    <div className="surface-card p-6 mt-8 max-w-md" role="alert">
      <p className="text-sm font-medium">Você não tem acesso a esta tela.</p>
      <Link href="/" className="inline-block mt-3 text-sm text-primary underline underline-offset-2 focus-ring rounded-sm">
        Voltar à Visão do mês
      </Link>
    </div>
  );
}
