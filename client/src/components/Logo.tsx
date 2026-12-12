/** Marca do produto: casa (família) sobre o azul de marca (`bg-primary`). */
export function Logo({ className = "w-8 h-8" }: { className?: string }) {
  return (
    <span className={`${className} rounded-lg bg-primary flex items-center justify-center shrink-0`} aria-hidden="true">
      <svg viewBox="0 0 32 32" className="w-3/4 h-3/4" fill="none" stroke="hsl(var(--primary-foreground))" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 22V13.5L16 7l8 6.5V22" />
        <path d="M12.5 22v-5h7v5" />
      </svg>
    </span>
  );
}
