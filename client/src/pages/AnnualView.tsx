import { useState, useEffect } from "react";
import { api } from "../lib/api";
import { CabecalhoConteudo } from "../components/CabecalhoConteudo";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { GraficoAnual, type LinhaAnual } from "../components/GraficoAnual";
import { ErroCarregar } from "../components/ErroCarregar";

const formatCurrency = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

// Zero fica neutro; saldo positivo/negativo usa a mesma semântica de cor do resto do app.
const corValor = (cents: number, cor: string) => (cents === 0 ? "text-muted-foreground" : cor);
const corSaldo = (cents: number) =>
  cents > 0 ? "text-success" : cents < 0 ? "text-destructive" : "text-muted-foreground";

const monthNames = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

export default function AnnualView() {
  const [year, setYear] = useState(() => new Date().getFullYear().toString());
  const [summary, setSummary] = useState<LinhaAnual[]>([]);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    setFalhou(false);
    api.getAnnualSummary(year).then(setSummary).catch(() => setFalhou(true));
  }, [year, tentativa]);

  const hoje = new Date();
  const mesAtualIdx = String(hoje.getFullYear()) === year ? hoje.getMonth() : -1;

  const totalEntries = summary.reduce((acc, s) => acc + s.entriesCents, 0);
  const totalExits = summary.reduce((acc, s) => acc + s.exitsCents, 0);
  const totalBalance = totalEntries - totalExits;

  return (
    <div>
      <CabecalhoConteudo
        titulo="Panorama do ano"
        subtitulo="Quanto entrou, quanto saiu e quanto sobrou em cada mês"
        seletorDireita={
          <div className="surface-card-sm px-2 py-1.5 flex items-center gap-2">
            <button
              type="button"
              className="w-10 h-10 rounded-md hover:bg-secondary text-muted-foreground transition-smooth focus-ring"
              onClick={() => setYear(String(parseInt(year) - 1))}
              aria-label="Ano anterior"
            >
              <ChevronLeft className="w-4 h-4 mx-auto" />
            </button>
            <span className="text-sm font-medium tabular-nums min-w-[80px] text-center">{year}</span>
            <button
              type="button"
              className="w-10 h-10 rounded-md hover:bg-secondary text-muted-foreground transition-smooth focus-ring"
              onClick={() => setYear(String(parseInt(year) + 1))}
              aria-label="Próximo ano"
            >
              <ChevronRight className="w-4 h-4 mx-auto" />
            </button>
          </div>
        }
      />

      {falhou ? <ErroCarregar oQue="o panorama do ano" aoTentarDeNovo={() => setTentativa((n) => n + 1)} /> : null}

      <div className="surface-card overflow-hidden">
        {/* Celular (< 768px): um cartão por mês, sem tabela larga (DEV-448). */}
        <ul className="md:hidden divide-y divide-border" aria-label={`Panorama de ${year}`}>
          {summary.map((row, idx) => (
            <li key={row.month} className={["px-4 py-3", idx === mesAtualIdx ? "bg-accent" : ""].join(" ")}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-medium">{monthNames[idx] ?? row.month}{idx === mesAtualIdx ? " (este mês)" : ""}</span>
                <span className={`text-sm tabular-nums font-semibold whitespace-nowrap ${corSaldo(row.balanceCents)}`}>
                  <span className="sr-only">Saldo </span>
                  {formatCurrency(row.balanceCents)}
                </span>
              </div>
              <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
                <div className="flex gap-1">
                  <dt className="text-muted-foreground">Entradas</dt>
                  <dd className={`tabular-nums font-medium ${corValor(row.entriesCents, "text-success")}`}>
                    {formatCurrency(row.entriesCents)}
                  </dd>
                </div>
                <div className="flex gap-1">
                  <dt className="text-muted-foreground">Saídas</dt>
                  <dd className="tabular-nums font-medium">
                    {formatCurrency(row.exitsCents)}
                  </dd>
                </div>
              </dl>
            </li>
          ))}
          <li className="px-4 py-3 bg-muted/30">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-semibold">Total</span>
              <span className={`text-sm tabular-nums font-semibold whitespace-nowrap ${corSaldo(totalBalance)}`}>
                <span className="sr-only">Saldo </span>
                {formatCurrency(totalBalance)}
              </span>
            </div>
            <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
              <div className="flex gap-1">
                <dt className="text-muted-foreground">Entradas</dt>
                <dd className="tabular-nums font-semibold">{formatCurrency(totalEntries)}</dd>
              </div>
              <div className="flex gap-1">
                <dt className="text-muted-foreground">Saídas</dt>
                <dd className="tabular-nums font-semibold">{formatCurrency(totalExits)}</dd>
              </div>
            </dl>
          </li>
        </ul>

        {/* Tablet e desktop: tabela. */}
        <div className="hidden md:block overflow-x-auto relative">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground bg-muted/60 border-b border-border">
                <th scope="col" className="text-left font-medium px-5 py-3">Mês</th>
                <th scope="col" className="text-right font-medium px-5 py-3">Entradas</th>
                <th scope="col" className="text-right font-medium px-5 py-3">Saídas</th>
                <th scope="col" className="text-right font-medium px-5 py-3">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {summary.map((row, idx) => (
                <tr
                  key={row.month}
                  className={["hover:bg-muted/30 transition-smooth border-b border-border", idx === mesAtualIdx ? "bg-accent" : ""].join(" ")}
                >
                  <td className={["px-5 py-3.5", idx === mesAtualIdx ? "font-semibold" : "text-muted-foreground"].join(" ")}>
                    {monthNames[idx] ?? row.month}
                    {idx === mesAtualIdx ? <span className="ml-2 text-xs font-medium text-primary">este mês</span> : null}
                  </td>
                  <td className={`px-5 py-3.5 text-right tabular-nums font-medium ${corValor(row.entriesCents, "text-success")}`}>
                    {formatCurrency(row.entriesCents)}
                  </td>
                  <td className="px-5 py-3.5 text-right tabular-nums font-medium">
                    {formatCurrency(row.exitsCents)}
                  </td>
                  <td className={`px-5 py-3.5 text-right tabular-nums font-semibold ${corSaldo(row.balanceCents)}`}>
                    {formatCurrency(row.balanceCents)}
                  </td>
                </tr>
              ))}
              <tr className="bg-muted/30">
                <td className="px-5 py-3.5 font-semibold">Total</td>
                <td className="px-5 py-3.5 text-right tabular-nums font-semibold">{formatCurrency(totalEntries)}</td>
                <td className="px-5 py-3.5 text-right tabular-nums font-semibold">{formatCurrency(totalExits)}</td>
                <td className={`px-5 py-3.5 text-right tabular-nums font-semibold ${corSaldo(totalBalance)}`}>
                  {formatCurrency(totalBalance)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <GraficoAnual ano={year} dados={summary} rotulosMes={monthNames} formatarMoeda={formatCurrency} />
    </div>
  );
}

