-- =============================================================================
-- 0002_refresh_tokens_down.sql  (DEV-439, plano de rollback B da v2.0.0)
--
-- Desfaz migrations/0002_refresh_tokens.sql: remove a tabela refresh_tokens.
-- Efeito: quem entrou pelo login por token (PWA/app) precisa entrar de novo.
-- Login pelo navegador (cookie de sessao) nao e afetado.
--
-- Rollback B so vale com aprovacao explicita do Luan na hora (nao esta coberto
-- pela excecao do RUNBOOK). O rollback padrao e restaurar o backup (plano A).
-- Ordem: rodar este antes do 0001_multiusuario_workspaces_down.sql.
-- Idempotente: rodar de novo nao faz nada.
--   psql "<url>" -v ON_ERROR_STOP=1 -f migrations/rollback/0002_refresh_tokens_down.sql
-- =============================================================================

SET client_min_messages = warning;

BEGIN;
DROP TABLE IF EXISTS refresh_tokens;
COMMIT;
