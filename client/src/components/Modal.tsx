import { useEffect, useRef, type ReactNode } from "react";

type Props = {
  aoFechar: () => void;
  /** Nome acessível do diálogo (aria-label). */
  rotulo: string;
  /** Classe de largura máxima, ex.: "max-w-[420px]". */
  largura?: string;
  /** Clicar no fundo escuro fecha o diálogo. Desligue em formulários, para não perder o que foi digitado. */
  fecharAoClicarFora?: boolean;
  children: ReactNode;
};

const FOCAVEIS =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal único e acessível: role="dialog", aria-modal, Esc fecha,
 * foco preso dentro do diálogo e devolvido ao elemento de origem.
 */
export default function Modal({ aoFechar, rotulo, largura = "max-w-[600px]", fecharAoClicarFora = true, children }: Props) {
  const dialogoRef = useRef<HTMLDivElement>(null);
  const aoFecharRef = useRef(aoFechar);
  aoFecharRef.current = aoFechar;

  useEffect(() => {
    const origem = document.activeElement as HTMLElement | null;
    const dialogo = dialogoRef.current;
    if (dialogo) {
      const primeiro = dialogo.querySelector<HTMLElement>("input, select, textarea") ?? dialogo.querySelector<HTMLElement>(FOCAVEIS);
      (primeiro ?? dialogo).focus();
    }

    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        aoFecharRef.current();
        return;
      }
      if (e.key !== "Tab" || !dialogoRef.current) return;
      const itens = Array.from(dialogoRef.current.querySelectorAll<HTMLElement>(FOCAVEIS)).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );
      if (itens.length === 0) {
        e.preventDefault();
        return;
      }
      const primeiroItem = itens[0];
      const ultimoItem = itens[itens.length - 1];
      const ativo = document.activeElement;
      if (e.shiftKey && (ativo === primeiroItem || !dialogoRef.current.contains(ativo))) {
        e.preventDefault();
        ultimoItem.focus();
      } else if (!e.shiftKey && (ativo === ultimoItem || !dialogoRef.current.contains(ativo))) {
        e.preventDefault();
        primeiroItem.focus();
      }
    };

    document.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      origem?.focus?.();
    };
  }, []);

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-safe-4" onClick={fecharAoClicarFora ? aoFechar : undefined}>
      <div
        ref={dialogoRef}
        role="dialog"
        aria-modal="true"
        aria-label={rotulo}
        tabIndex={-1}
        className={`surface-card shadow-card-lg w-full ${largura} max-h-full overflow-y-auto overscroll-contain p-0 outline-none`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
