type Props = {
  className?: string;
  /** `claro`: sobre fundo claro (login, topo no celular). `escuro`: sobre o menu verde. */
  fundo?: "claro" | "escuro";
};

/**
 * Marca do produto no brand LifeStack: casa (família) em quadrado verde, porta em âmbar
 * (o único acento do brand). Mesmo desenho do favicon e dos ícones do PWA.
 */
export function Logo({ className = "w-8 h-8", fundo = "claro" }: Props) {
  const quadrado = fundo === "escuro" ? "bg-brand-luminoso" : "bg-primary";
  const traco = fundo === "escuro" ? "#101714" : "#FAF8F3";
  return (
    <span className={`${className} rounded-lg ${quadrado} flex items-center justify-center shrink-0`} aria-hidden="true">
      <svg viewBox="0 0 32 32" className="w-3/4 h-3/4" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 22V13.5L16 7l8 6.5V22" stroke={traco} />
        <path d="M12.5 22v-5h7v5" stroke="#D98E12" />
      </svg>
    </span>
  );
}
