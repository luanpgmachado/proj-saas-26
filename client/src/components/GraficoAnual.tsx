import { useEffect, useId, useState } from "react";

/** Linha do `GET /api/years/{year}/summary` (AnnualSummaryRow). */
export type LinhaAnual = {
  month: string;
  entriesCents: number;
  exitsCents: number;
  balanceCents: number;
};

type Props = {
  ano: string;
  dados: LinhaAnual[];
  rotulosMes: string[];
  formatarMoeda: (cents: number) => string;
};

// Cores só por token do tema; nada de cor fixa no componente.
const COR = {
  entrada: "hsl(var(--success))",
  saida: "hsl(var(--destructive))",
  saldo: "hsl(var(--foreground))",
  neutro: "hsl(var(--muted-foreground))",
  grade: "hsl(var(--border))",
  fundo: "hsl(var(--surface))",
};

// Eixo Y: "R$ 5 mil" no desktop; em tela estreita só "5 mil" (a tabela e o rótulo acessível têm o valor exato).
const formatoEixo = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});
const formatoEixoEstreito = new Intl.NumberFormat("pt-BR", {
  notation: "compact",
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

/** Passo "redondo" (1, 2, 2,5, 5 × 10^n) para ~4 divisões do eixo. */
function passoRedondo(amplitude: number, divisoes: number): number {
  const bruto = amplitude / divisoes;
  const potencia = Math.pow(10, Math.floor(Math.log10(bruto)));
  const fracao = bruto / potencia;
  const fator = fracao <= 1 ? 1 : fracao <= 2 ? 2 : fracao <= 2.5 ? 2.5 : fracao <= 5 ? 5 : 10;
  return fator * potencia;
}

/** Largura do container, para desenhar o SVG em pixels reais (texto legível em 390px). */
function useLargura<T extends HTMLElement>() {
  // Ref de callback: o container só existe depois que os dados chegam.
  const [el, setEl] = useState<T | null>(null);
  const [largura, setLargura] = useState(0);
  useEffect(() => {
    if (!el) return;
    const medir = () => setLargura(Math.floor(el.getBoundingClientRect().width));
    medir();
    if (typeof ResizeObserver === "undefined") return;
    const obs = new ResizeObserver(medir);
    obs.observe(el);
    return () => obs.disconnect();
  }, [el]);
  return [setEl, largura] as const;
}

export function resumoAcessivel({ ano, dados, rotulosMes, formatarMoeda }: Props): string {
  const base = `Evolução de ${ano}: entradas, saídas e saldo por mês.`;
  let melhor = 0;
  let pior = 0;
  dados.forEach((linha, i) => {
    if (linha.balanceCents > dados[melhor].balanceCents) melhor = i;
    if (linha.balanceCents < dados[pior].balanceCents) pior = i;
  });
  const nome = (i: number) => rotulosMes[i] ?? dados[i].month;
  const partes = [base];
  if (dados[melhor].balanceCents !== dados[pior].balanceCents) {
    partes.push(`Melhor mês: ${nome(melhor)}, saldo de ${formatarMoeda(dados[melhor].balanceCents)}.`);
    partes.push(`Pior mês: ${nome(pior)}, saldo de ${formatarMoeda(dados[pior].balanceCents)}.`);
  }
  const negativos = dados.filter((l) => l.balanceCents < 0).length;
  partes.push(
    negativos === 0
      ? "Nenhum mês com saldo negativo."
      : `${negativos} ${negativos === 1 ? "mês" : "meses"} com saldo negativo.`,
  );
  partes.push("Os valores de cada mês estão na tabela.");
  return partes.join(" ");
}

/**
 * Gráfico simples do Panorama Anual: barras de entradas e saídas e linha do saldo.
 * Reforço visual da tabela (UX_BLUEPRINT): sem interação e sem animação.
 * Cor nunca é o único sinal: saídas têm hachura, o saldo é linha, e o eixo do zero é marcado.
 */
export function GraficoAnual(props: Props) {
  const { ano, dados, rotulosMes } = props;
  const [ref, largura] = useLargura<HTMLDivElement>();
  const idHachura = `hachura-saida-${useId().replace(/:/g, "")}`;

  if (dados.length === 0) return null;

  const semLancamentos = dados.every((l) => l.entriesCents === 0 && l.exitsCents === 0);

  return (
    <section className="surface-card p-5 mt-6" aria-labelledby="titulo-grafico-anual">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
        <h3 id="titulo-grafico-anual" className="text-base font-semibold">
          Evolução do ano
        </h3>
        {semLancamentos ? null : <Legenda idHachura={idHachura} />}
      </div>

      {semLancamentos ? (
        <p className="text-sm text-muted-foreground py-6 text-center">
          Sem lançamentos em {ano}. O gráfico aparece quando houver entradas ou saídas.
        </p>
      ) : (
        <div ref={ref} className="w-full">
          {largura > 0 ? (
            <GraficoAnualSvg {...props} largura={largura} idHachura={idHachura} rotulo={resumoAcessivel(props)} />
          ) : (
            <div style={{ height: 240 }} />
          )}
        </div>
      )}
    </section>
  );
}

/** Só o desenho, com largura fixa (útil fora do navegador). */
export function GraficoAnualSvg({
  dados,
  rotulosMes,
  largura,
  idHachura,
  rotulo,
}: Props & { largura: number; idHachura: string; rotulo: string }) {
  const estreito = largura < 480;
  const altura = estreito ? 220 : 260;
  const margem = { topo: 12, direita: 8, base: 24, esquerda: estreito ? 44 : 72 };
  const areaL = Math.max(largura - margem.esquerda - margem.direita, 1);
  const areaA = altura - margem.topo - margem.base;

  const valores = dados.flatMap((l) => [l.entriesCents, l.exitsCents, l.balanceCents]);
  const minBruto = Math.min(0, ...valores);
  const maxBruto = Math.max(0, ...valores);
  const passo = passoRedondo(maxBruto - minBruto || 1, 4);
  const min = Math.floor(minBruto / passo) * passo;
  const max = Math.ceil(maxBruto / passo) * passo || passo;

  const y = (v: number) => margem.topo + ((max - v) / (max - min)) * areaA;
  const faixa = areaL / dados.length;
  const larguraBarra = Math.max(Math.min(faixa * 0.32, 18), 3);
  const centro = (i: number) => margem.esquerda + faixa * i + faixa / 2;
  const y0 = y(0);

  const marcas: number[] = [];
  for (let v = min; v <= max + passo / 2; v += passo) marcas.push(v);

  const pontosSaldo = dados.map((l, i) => `${centro(i)},${y(l.balanceCents)}`).join(" ");

  return (
    <svg
      role="img"
      aria-label={rotulo}
      width={largura}
      height={altura}
      viewBox={`0 0 ${largura} ${altura}`}
      className="block"
    >
      <defs>
        <pattern id={idHachura} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill={COR.fundo} />
          <rect width="3" height="6" fill={COR.saida} />
        </pattern>
      </defs>

      {/* Grade e eixo Y */}
      {marcas.map((v) => (
        <g key={v}>
          <line
            x1={margem.esquerda}
            x2={largura - margem.direita}
            y1={y(v)}
            y2={y(v)}
            stroke={v === 0 ? COR.neutro : COR.grade}
            strokeWidth={v === 0 ? 1.5 : 1}
          />
          <text
            x={margem.esquerda - 6}
            y={y(v)}
            textAnchor="end"
            dominantBaseline="middle"
            fontSize={estreito ? 10 : 11}
            style={{ fill: COR.neutro, fontVariantNumeric: "tabular-nums" }}
          >
            {(estreito ? formatoEixoEstreito : formatoEixo).format(v / 100)}
          </text>
        </g>
      ))}

      {/* Barras: entradas (sólida) e saídas (hachurada, com contorno) */}
      {dados.map((l, i) => {
        const xEntrada = centro(i) - larguraBarra - 1;
        const xSaida = centro(i) + 1;
        const topoEntrada = y(l.entriesCents);
        const topoSaida = y(l.exitsCents);
        return (
          <g key={l.month}>
            {l.entriesCents > 0 ? (
              <rect x={xEntrada} y={topoEntrada} width={larguraBarra} height={Math.max(y0 - topoEntrada, 1)} fill={COR.entrada} />
            ) : null}
            {l.exitsCents > 0 ? (
              <rect
                x={xSaida + 0.5}
                y={topoSaida + 0.5}
                width={larguraBarra - 1}
                height={Math.max(y0 - topoSaida - 1, 1)}
                fill={`url(#${idHachura})`}
                stroke={COR.saida}
                strokeWidth={1}
              />
            ) : null}
          </g>
        );
      })}

      {/* Linha do saldo */}
      <polyline points={pontosSaldo} fill="none" stroke={COR.saldo} strokeWidth={2} strokeLinejoin="round" />
      {dados.map((l, i) => {
        const cor = l.balanceCents > 0 ? COR.entrada : l.balanceCents < 0 ? COR.saida : COR.neutro;
        return (
          <circle
            key={l.month}
            cx={centro(i)}
            cy={y(l.balanceCents)}
            r={estreito ? 3 : 3.5}
            fill={l.balanceCents === 0 ? COR.fundo : cor}
            stroke={l.balanceCents === 0 ? COR.neutro : COR.fundo}
            strokeWidth={1.5}
          />
        );
      })}

      {/* Eixo X */}
      {dados.map((l, i) => (
        <text
          key={l.month}
          x={centro(i)}
          y={altura - 6}
          textAnchor="middle"
          fontSize={estreito ? 10 : 11}
          style={{ fill: COR.neutro }}
        >
          {rotulosMes[i] ?? l.month.slice(5)}
        </text>
      ))}
    </svg>
  );
}

function Legenda({ idHachura }: { idHachura: string }) {
  const item = "flex items-center gap-2";
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground" aria-hidden="true">
      <li className={item}>
        <svg width="12" height="12">
          <rect width="12" height="12" fill={COR.entrada} />
        </svg>
        Entradas
      </li>
      <li className={item}>
        <svg width="12" height="12">
          <defs>
            <pattern id={`${idHachura}-legenda`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill={COR.fundo} />
              <rect width="3" height="6" fill={COR.saida} />
            </pattern>
          </defs>
          <rect x="0.5" y="0.5" width="11" height="11" fill={`url(#${idHachura}-legenda)`} stroke={COR.saida} />
        </svg>
        Saídas
      </li>
      <li className={item}>
        <svg width="18" height="12">
          <line x1="0" x2="18" y1="6" y2="6" stroke={COR.saldo} strokeWidth="2" />
          <circle cx="9" cy="6" r="3" fill={COR.saldo} />
        </svg>
        Saldo
      </li>
    </ul>
  );
}
