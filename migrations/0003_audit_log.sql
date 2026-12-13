-- v2.0.0 / DEV-445: trilha de auditoria das acoes de governanca de acesso (audit_log).
-- Coberto pela excecao aprovada em 2026-12-12 (docs/canonicos/RUNBOOK.md).
-- Em producao, so o Luan executa, depois do backup e do ensaio (DEV-439/DEV-442),
-- depois da 0001 (precisa de workspaces) e da 0002.
-- Idempotente: pode rodar de novo sem efeito. Nao altera nem apaga dados existentes.

BEGIN;

CREATE TABLE IF NOT EXISTS audit_log (
  id serial PRIMARY KEY,
  workspace_id integer,
  actor_user_id integer,
  action varchar(50) NOT NULL,
  target_type varchar(20) NOT NULL,
  target_id varchar(64),
  metadata jsonb,
  created_at timestamp NOT NULL DEFAULT now(),
  -- Nomes iguais aos que o drizzle gera a partir de shared/schema.ts.
  -- Excluir ator ou workspace preserva o historico (set null).
  CONSTRAINT audit_log_workspace_id_workspaces_id_fk FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE SET NULL,
  CONSTRAINT audit_log_actor_user_id_users_id_fk FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS audit_log_workspace_id_idx ON audit_log (workspace_id);

COMMIT;

-- Rollback (plano B, so com aprovacao do Luan na hora; apaga a trilha registrada ate ali):
--   migrations/rollback/0003_audit_log_down.sql (rodar antes dos rollbacks da 0002 e da 0001).
