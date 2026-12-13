/// <reference types="vite/client" />

// Registra o service worker mínimo do PWA (client/public/sw.js), só no build de produção.
// Fica no mesmo domínio, compatível com a CSP `script-src 'self'`.
export function registrarServiceWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Sem service worker o app continua funcionando; só não fica disponível sem internet.
    });
  });
}
