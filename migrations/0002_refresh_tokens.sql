-- v2.0.0 / DEV-436: refresh tokens do login por token (PWA e app).
-- Coberto pela excecao aprovada em 2026-12-12 (docs/canonicos/RUNBOOK.md).
-- Em producao, so o Luan executa, depois do backup e do ensaio (DEV-439/DEV-442).
-- Idempotente: pode rodar de novo sem efeito. Nao altera nem apaga dados existentes.

BEGIN;

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id serial PRIMARY KEY,
  user_id integer NOT NULL,
  token_hash varchar(64) NOT NULL,
  family_id varchar(64) NOT NULL,
  device_name varchar(100),
  expires_at timestamp NOT NULL,
  last_used_at timestamp,
  revoked_at timestamp,
  created_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT refresh_tokens_token_hash_unique UNIQUE (token_hash),
  -- Nomes iguais aos que o drizzle gera a partir de shared/schema.ts.
  CONSTRAINT refresh_tokens_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS refresh_tokens_user_id_idx ON refresh_tokens (user_id);
CREATE INDEX IF NOT EXISTS refresh_tokens_family_id_idx ON refresh_tokens (family_id);

COMMIT;

-- Rollback (so se necessario, antes de qualquer cliente usar login por token):
--   DROP TABLE IF EXISTS refresh_tokens;
