import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";

const controle = "campo";

type CampoProps = InputHTMLAttributes<HTMLInputElement> & { rotulo: string; className?: string };

/** Campo de texto com rótulo associado. */
export function Campo({ rotulo, className = "", ...rest }: CampoProps) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-muted-foreground mb-1">{rotulo}</span>
      <input className={`${controle} ${className}`} {...rest} />
    </label>
  );
}

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & { rotulo: string; children: ReactNode };

/** Select com rótulo associado. */
export function Select({ rotulo, className = "", children, ...rest }: SelectProps) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-muted-foreground mb-1">{rotulo}</span>
      <select className={`${controle} ${className}`} {...rest}>
        {children}
      </select>
    </label>
  );
}
