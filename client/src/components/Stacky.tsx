type Humor = "feliz" | "neutro" | "comemorando" | "pensando";

type Props = {
  humor?: Humor;
  className?: string;
};

/**
 * Stacky, mascote do brand LifeStack: robô de 3 camadas com tela escura e olhos/boca em LED.
 * Versão estática e decorativa (aria-hidden): só aparece onde a tela não mostra números
 * (estado vazio, login, confirmação). Cores do brand: verde #0E4D45/#147066/#3DB8A6, ambar #D98E12 só na antena.
 */
export function Stacky({ humor = "feliz", className = "w-24 h-32" }: Props) {
  const led = "#3DB8A6";
  const traco = { stroke: led, strokeWidth: 9, strokeLinecap: "round" as const, fill: "none" };
  const olhos =
    humor === "feliz" || humor === "comemorando" ? (
      <>
        <path d="M135 173 Q155 143 175 173" {...traco} />
        <path d="M225 173 Q245 143 265 173" {...traco} />
      </>
    ) : humor === "pensando" ? (
      <>
        <rect x={137} y={163} width={36} height={14} rx={7} fill={led} />
        <rect x={227} y={163} width={36} height={14} rx={7} fill={led} />
        <path d="M133 148 L177 148" {...traco} strokeWidth={7} />
      </>
    ) : (
      <>
        <ellipse cx={155} cy={165} rx={18} ry={24} fill={led} />
        <ellipse cx={245} cy={165} rx={18} ry={24} fill={led} />
      </>
    );
  const boca =
    humor === "pensando" ? (
      <rect x={180} y={210} width={40} height={8} rx={4} fill={led} />
    ) : (
      <path d="M172 206 Q200 232 228 206" {...traco} strokeWidth={8} />
    );
  // Braços para cima quando comemora; relaxados nos demais.
  const anguloEsq = humor === "comemorando" ? 150 : 25;
  const anguloDir = humor === "comemorando" ? -150 : -25;

  return (
    <svg viewBox="0 -40 400 600" className={className} aria-hidden="true" focusable="false">
      <ellipse cx={200} cy={548} rx={140} ry={16} fill="#101714" opacity={0.18} />
      <rect x={130} y={500} width={50} height={34} rx={14} fill="#101714" />
      <rect x={220} y={500} width={50} height={34} rx={14} fill="#101714" />
      <g transform={`rotate(${anguloEsq} 84 382)`}>
        <rect x={71} y={382} width={26} height={104} rx={13} fill="#147066" stroke="#101714" strokeWidth={6} />
        <circle cx={84} cy={494} r={22} fill="#147066" stroke="#101714" strokeWidth={6} />
      </g>
      <g transform={`rotate(${anguloDir} 316 382)`}>
        <rect x={303} y={382} width={26} height={104} rx={13} fill="#147066" stroke="#101714" strokeWidth={6} />
        <circle cx={316} cy={494} r={22} fill="#147066" stroke="#101714" strokeWidth={6} />
      </g>
      <rect x={60} y={432} width={280} height={78} rx={36} fill="#0E4D45" stroke="#101714" strokeWidth={6} />
      <rect x={75} y={358} width={250} height={80} rx={36} fill="#3DB8A6" stroke="#101714" strokeWidth={6} />
      <rect x={90} y={286} width={220} height={78} rx={36} fill="#147066" stroke="#101714" strokeWidth={6} />
      <line x1={200} y1={90} x2={200} y2={40} stroke="#101714" strokeWidth={8} />
      <circle cx={200} cy={34} r={15} fill="#D98E12" stroke="#101714" strokeWidth={5} />
      <rect x={194} y={258} width={12} height={34} fill="#101714" />
      <rect x={70} y={86} width={260} height={180} rx={58} fill="#E3EFE9" stroke="#101714" strokeWidth={6} />
      <rect x={92} y={106} width={216} height={140} rx={42} fill="#101714" />
      {olhos}
      {boca}
    </svg>
  );
}
