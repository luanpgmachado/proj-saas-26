// Service worker mínimo do PWA (DEV-441).
// - Só arquivos estáticos com hash (/assets/*) e ícones vão para o cache.
// - /api e qualquer dado financeiro NUNCA passam pelo cache: o service worker nem intercepta.
// - Navegação vai sempre para a rede; o index.html guardado só é usado sem internet.
// v2: ícones com as cores do brand LifeStack (o nome do ícone não muda, então o cache antigo precisa sair).
const CACHE = "financa-estaticos-v2";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((nomes) => Promise.all(nomes.filter((nome) => nome !== CACHE).map((nome) => caches.delete(nome))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api")) return;

  // Página: rede primeiro; sem internet, a última casca salva.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((resp) => {
          if (resp.ok) {
            const copia = resp.clone();
            caches.open(CACHE).then((cache) => cache.put("/", copia));
          }
          return resp;
        })
        .catch(() => caches.match("/").then((resp) => resp || Response.error())),
    );
    return;
  }

  // Estáticos com hash no nome não mudam: cache primeiro.
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(req).then(
        (salvo) =>
          salvo ||
          fetch(req).then((resp) => {
            if (resp.ok) {
              const copia = resp.clone();
              caches.open(CACHE).then((cache) => cache.put(req, copia));
            }
            return resp;
          }),
      ),
    );
  }
});
