import type { ButtonHTMLAttributes } from "react";

type Variante = "primario" | "secundario" | "destrutivo" | "perigo" | "fantasma";

const variantes: Record<Variante, string> = {
  primario: "btn-primario",
  secundario: "btn-secundario",
  destrutivo: "btn-destrutivo",
  perigo: "btn-perigo",
  fantasma: "h-9 px-3 text-muted-foreground hover:text-foreground hover:bg-secondary",
};

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; pequeno?: boolean };

/** Botão base. Estilos vivem em `index.css` (@layer components). */
export function Botao({ variante = "primario", pequeno = false, className = "", type = "button", ...rest }: Props) {
  return <button type={type} className={`btn ${variantes[variante]} ${pequeno ? "btn-sm" : ""} ${className}`} {...rest} />;
}
