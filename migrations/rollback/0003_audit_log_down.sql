-- =============================================================================
-- 0003_audit_log_down.sql  (DEV-445, plano de rollback B da v2.0.0)
--
-- Desfaz migrations/0003_audit_log.sql: remove a tabela audit_log.
-- Efeito: a trilha de auditoria registrada ate ali se perde. Nenhum outro dado
-- e afetado. O codigo da DEV-445 grava em audit_log, entao depois deste script
-- o app em producao tem que voltar para um codigo anterior a DEV-445.
--
-- Rollback B so vale com aprovacao explicita do Luan na hora (nao esta coberto
-- pela excecao do RUNBOOK). O rollback padrao e restaurar o backup (plano A).
-- Ordem: rodar este antes do 0002_refresh_tokens_down.sql e do
-- 0001_multiusuario_workspaces_down.sql (audit_log referencia workspaces e users).
-- Idempotente: rodar de novo nao faz nada.
--   psql "<url>" -v ON_ERROR_STOP=1 -f migrations/rollback/0003_audit_log_down.sql
-- =============================================================================

SET client_min_messages = warning;

BEGIN;
DROP TABLE IF EXISTS audit_log;
COMMIT;
