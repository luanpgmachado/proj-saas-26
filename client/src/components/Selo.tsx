import type { ReactNode } from "react";

type Tom = "sucesso" | "alerta" | "perigo" | "neutro";

const classes: Record<Tom, string> = {
  sucesso: "bg-success/10 text-success",
  alerta: "bg-warning/10 text-warning",
  perigo: "bg-destructive/10 text-destructive",
  neutro: "bg-muted text-muted-foreground",
};

export function Selo({ tom = "neutro", children }: { tom?: Tom; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium ${classes[tom]}`}>
      {children}
    </span>
  );
}
