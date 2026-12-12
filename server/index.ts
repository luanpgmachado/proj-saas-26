import express, { ErrorRequestHandler } from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import util from "util";
import routes from "./routes";
import { sessionMiddleware } from "./auth";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const isDev = process.env.NODE_ENV !== "production";
const PORT = process.env.PORT ? parseInt(process.env.PORT) : (isDev ? 3001 : 5000);
const HOST = "0.0.0.0";

// Confia em 1 hop de proxy reverso (Traefik/Coolify), que termina o TLS e repassa
// X-Forwarded-Proto. Sem isso, req.secure fica sempre false e o cookie de sessao
// (cookie.secure em server/auth.ts) nunca e emitido em producao; tambem corrige
// req.ip para o rate limiter de login (ver server/routes.ts).
app.set("trust proxy", 1);

app.disable("x-powered-by");

// Cabecalhos de seguranca. O front e servido pelo proprio Express (mesma origem),
// entao a CSP pode ser restrita; style-src precisa de 'unsafe-inline' por causa dos
// atributos style usados nos graficos.
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  );
  if (!isDev) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});

// CORS: em producao o front e same-origin, entao fica desligado. Use CORS_ORIGIN
// (lista separada por virgula) apenas se um front em outra origem for necessario.
if (isDev) {
  app.use(cors());
} else if (process.env.CORS_ORIGIN) {
  app.use(cors({ origin: process.env.CORS_ORIGIN.split(",").map((o) => o.trim()), credentials: true }));
}
app.use(express.json());
app.use(sessionMiddleware);
app.use("/api", routes);

app.use(express.static(path.join(__dirname, "public")));

app.get("*", (req, res, next) => {
  // Evita requests "pendurados" quando alguem chama /api ou /api/ sem rota.
  if (req.path.startsWith("/api")) return next();
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

function extrairMensagemErro(err: unknown): string | undefined {
  if (typeof (err as any)?.message === "string") {
    const mensagem = (err as any).message.trim();
    if (mensagem.length > 0) return mensagem;
  }

  if (typeof err === "string") {
    const mensagem = err.trim();
    if (mensagem.length > 0) return mensagem;
  }

  // Alguns erros do Node (ex: AggregateError de conexao) podem vir sem message no topo.
  const errosAgregados: unknown[] | undefined = (err as any)?.errors;
  if (Array.isArray(errosAgregados) && errosAgregados.length > 0) {
    for (const subErro of errosAgregados) {
      const msg = extrairMensagemErro(subErro);
      if (msg) return msg;
    }
  }

  return undefined;
}

const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  const status = typeof (err as any)?.statusCode === "number" ? (err as any).statusCode : 500;
  const isProd = process.env.NODE_ENV === "production";
  const mensagemDev = extrairMensagemErro(err) ?? "Internal Server Error";
  const mensagem = status >= 500 && isProd ? "Internal Server Error" : mensagemDev;

  console.error("Error:", mensagemDev);
  console.error(util.inspect(err, { depth: 6, colors: false }));

  res.status(status).json({ error: mensagem });
};
app.use(errorHandler);

app.listen(PORT, HOST, () => {
  console.log(`Server running on http://${HOST}:${PORT}`);
});
