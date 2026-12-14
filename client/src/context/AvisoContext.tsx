import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

type Tipo = "sucesso" | "erro";
type Aviso = { id: number; texto: string; tipo: Tipo };

type Ctx = {
  /** Mostra uma confirmação (sucesso) ou um erro de ação, no rodapé da tela, por alguns segundos. */
  avisar: (texto: string, tipo?: Tipo) => void;
};

const AvisoContext = createContext<Ctx>({ avisar: () => {} });

export function useAviso() {
  return useContext(AvisoContext);
}

/**
 * Feedback de ação (salvou, excluiu, deu erro). Sucesso usa `role="status"`; erro usa `role="alert"`
 * e fica mais tempo na tela. Sem animação de entrada (UX_BLUEPRINT).
 */
export function AvisoProvider({ children }: { children: ReactNode }) {
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const proximoId = useRef(0);
  const temporizador = useRef<number | undefined>(undefined);

  const avisar = useCallback((texto: string, tipo: Tipo = "sucesso") => {
    window.clearTimeout(temporizador.current);
    proximoId.current += 1;
    setAviso({ id: proximoId.current, texto, tipo });
    temporizador.current = window.setTimeout(() => setAviso(null), tipo === "erro" ? 8000 : 4000);
  }, []);

  useEffect(() => () => window.clearTimeout(temporizador.current), []);

  const valor = useMemo(() => ({ avisar }), [avisar]);

  return (
    <AvisoContext.Provider value={valor}>
      {children}
      <div className="fixed inset-x-0 bottom-0 z-[70] flex justify-center px-4 pb-safe pointer-events-none">
        {aviso ? (
          <div
            key={aviso.id}
            role={aviso.tipo === "erro" ? "alert" : "status"}
            className={[
              "pointer-events-auto mb-4 max-w-md rounded-md border px-4 py-3 text-sm font-medium shadow-card-lg",
              aviso.tipo === "erro"
                ? "border-destructive/40 bg-surface text-destructive"
                : "border-brand-2/30 bg-accent text-accent-foreground",
            ].join(" ")}
          >
            {aviso.texto}
          </div>
        ) : null}
      </div>
    </AvisoContext.Provider>
  );
}
