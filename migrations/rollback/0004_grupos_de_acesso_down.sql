-- =============================================================================
-- 0004_grupos_de_acesso_down.sql  (DEV-443, plano de rollback B)
--
-- Desfaz migrations/0004_grupos_de_acesso.sql: remove as colunas novas de tokens
-- (workspace_id, group_id, workspace_name) e as tabelas user_access_groups,
-- access_group_permissions e access_groups.
-- Efeito: grupos, permissoes e vinculos aos grupos se perdem. Convites pendentes
-- voltam a valer para o workspace de quem convidou (comportamento anterior); convite
-- pendente para workspace novo perde o destino (cancele e convide de novo depois).
-- Dados financeiros, usuarios e workspaces nao sao afetados. O codigo da DEV-443
-- depende destas tabelas, entao depois deste script o app em producao tem que voltar
-- para um codigo anterior a DEV-443.
--
-- Rollback B so vale com aprovacao explicita do Luan na hora (nao esta coberto
-- pela excecao do RUNBOOK). O rollback padrao e restaurar o backup (plano A).
-- Ordem: rodar este antes do 0003_audit_log_down.sql, do 0002 e do 0001.
-- Idempotente: rodar de novo nao faz nada.
--   psql "<url>" -v ON_ERROR_STOP=1 -f migrations/rollback/0004_grupos_de_acesso_down.sql
-- =============================================================================

SET client_min_messages = warning;

BEGIN;
ALTER TABLE tokens DROP CONSTRAINT IF EXISTS tokens_group_id_access_groups_id_fk;
ALTER TABLE tokens DROP CONSTRAINT IF EXISTS tokens_workspace_id_workspaces_id_fk;
ALTER TABLE tokens DROP COLUMN IF EXISTS group_id;
ALTER TABLE tokens DROP COLUMN IF EXISTS workspace_id;
ALTER TABLE tokens DROP COLUMN IF EXISTS workspace_name;
DROP TABLE IF EXISTS user_access_groups;
DROP TABLE IF EXISTS access_group_permissions;
DROP TABLE IF EXISTS access_groups;
COMMIT;
