-- =============================================================================
-- 0001_multiusuario_workspaces_down.sql  (DEV-439, plano de rollback B da v2.0.0)
--
-- Desfaz migrations/0001_multiusuario_workspaces.sql e devolve o banco ao schema
-- da v1.x, MANTENDO os lancamentos feitos depois da migracao. Use quando a v2
-- ja recebeu dados novos que nao podem ser perdidos; se nada foi lancado desde
-- a migracao, prefira restaurar o backup (plano A).
--
-- Rollback B so vale com aprovacao explicita do Luan na hora (nao esta coberto
-- pela excecao do RUNBOOK). Depois dele, o app em producao tem que voltar para o
-- codigo da v1.x: o codigo da v2 nao funciona sem workspaces.
--
-- Recusa e nao altera nada se:
--   * houver mais de um workspace (na v1 todos os dados sao compartilhados; juntar
--     workspaces exporia os dados de um grupo para o outro);
--   * houver usuario bloqueado (a v1 nao tem bloqueio; ele voltaria a entrar).
--
-- Ordem: rodar 0002_refresh_tokens_down.sql antes deste (se a 0002 foi aplicada).
-- Roda numa transacao unica e e idempotente.
--   psql "<url>" -v ON_ERROR_STOP=1 -f migrations/rollback/0001_multiusuario_workspaces_down.sql
-- =============================================================================

SET client_min_messages = warning;

BEGIN;

DO $$
DECLARE
  t text;
  qtd bigint;
BEGIN
  IF to_regclass('public.workspaces') IS NOT NULL THEN
    SELECT count(*) INTO qtd FROM workspaces;
    IF qtd > 1 THEN
      RAISE EXCEPTION 'Ha % workspaces; rollback B abortado (usar o plano A, restaurar backup).', qtd;
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'status') THEN
    EXECUTE 'SELECT count(*) FROM users WHERE status <> ''active''' INTO qtd;
    IF qtd > 0 THEN
      RAISE EXCEPTION 'Ha % usuario(s) bloqueado(s); a v1 nao tem bloqueio. Resolva antes (excluir ou desbloquear) e rode de novo.', qtd;
    END IF;
  END IF;

  FOREACH t IN ARRAY ARRAY[
    'categories', 'payment_methods', 'recurrences', 'transactions',
    'goals', 'reserves', 'investments'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT IF EXISTS %I', t, t || '_workspace_id_workspaces_id_fk');
    EXECUTE format('DROP INDEX IF EXISTS %I', t || '_workspace_id_idx');
    EXECUTE format('ALTER TABLE %I DROP COLUMN IF EXISTS workspace_id', t);
  END LOOP;
END $$;

DROP TABLE IF EXISTS workspace_members;
DROP TABLE IF EXISTS workspaces;

ALTER TABLE users DROP COLUMN IF EXISTS last_login_at;
ALTER TABLE users DROP COLUMN IF EXISTS status;

COMMIT;
