-- =============================================================================
-- 0001_multiusuario_workspaces.sql  (DEV-435, release v2.0.0)
--
-- Da dono aos dados financeiros: cria workspaces e vinculos, poe todos os
-- registros atuais no workspace "Família", liga todos os usuarios atuais a ele e
-- so entao aplica NOT NULL + FK em workspace_id. Adiciona status e last_login_at
-- em users.
--
-- Pre-requisito: banco com o schema da v1.x (tabelas criadas pelo shared/schema.ts
-- anterior a v2.0.0).
--
-- Seguranca (docs/canonicos/RUNBOOK.md, excecao v2.0.0):
--   * Em producao, so o Luan executa, depois de backup + ensaio em copia (DEV-439)
--     e na janela da DEV-442. Agentes nao executam em producao.
--   * Execucao: psql "<url>" -v ON_ERROR_STOP=1 -f migrations/0001_multiusuario_workspaces.sql
--
-- O script roda numa unica transacao (tudo ou nada) e e idempotente: rodar de
-- novo sobre um banco ja migrado nao altera nada. Nao apaga nem altera linhas
-- existentes alem de preencher workspace_id; contagens por tabela ficam iguais
-- (conferir com scripts/db/contagem_linhas.sql antes e depois).
-- =============================================================================

SET client_min_messages = warning;

BEGIN;

-- 1) Tabelas novas --------------------------------------------------------------

CREATE TABLE IF NOT EXISTS workspaces (
  id serial PRIMARY KEY,
  name varchar(255) NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workspace_members (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL,
  user_id integer NOT NULL,
  role varchar(20) NOT NULL DEFAULT 'member',
  created_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT workspace_members_user_id_unique UNIQUE (user_id)
);

ALTER TABLE workspace_members DROP CONSTRAINT IF EXISTS workspace_members_workspace_id_workspaces_id_fk;
ALTER TABLE workspace_members ADD CONSTRAINT workspace_members_workspace_id_workspaces_id_fk
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE;
ALTER TABLE workspace_members DROP CONSTRAINT IF EXISTS workspace_members_user_id_users_id_fk;
ALTER TABLE workspace_members ADD CONSTRAINT workspace_members_user_id_users_id_fk
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS workspace_members_workspace_id_idx ON workspace_members (workspace_id);

-- 2) Usuarios: status e ultimo login -------------------------------------------

ALTER TABLE users ADD COLUMN IF NOT EXISTS status varchar(20) NOT NULL DEFAULT 'active';
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at timestamp;

-- 3) Workspace "Família" e vinculos dos usuarios atuais -------------------------

-- Cria o workspace so se o banco ainda nao tem nenhum (primeira execucao).
INSERT INTO workspaces (name)
SELECT 'Família'
WHERE NOT EXISTS (SELECT 1 FROM workspaces);

-- Todo usuario sem vinculo entra no workspace "Família".
-- Papel: owner para quem e admin da plataforma (is_admin), member para os demais.
INSERT INTO workspace_members (workspace_id, user_id, role)
SELECT f.id, u.id, CASE WHEN u.is_admin THEN 'owner' ELSE 'member' END
FROM users u
CROSS JOIN (SELECT min(id) AS id FROM workspaces WHERE name = 'Família') f
WHERE f.id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM workspace_members m WHERE m.user_id = u.id);

-- Regra canonica: workspace com membros tem ao menos um owner. Se nenhum usuario
-- e admin, o usuario mais antigo do workspace vira owner.
UPDATE workspace_members m
SET role = 'owner'
WHERE m.id IN (
  SELECT DISTINCT ON (wm.workspace_id) wm.id
  FROM workspace_members wm
  JOIN users u ON u.id = wm.user_id
  WHERE NOT EXISTS (
    SELECT 1 FROM workspace_members o
    WHERE o.workspace_id = wm.workspace_id AND o.role = 'owner'
  )
  ORDER BY wm.workspace_id, u.created_at, u.id
);

-- 4) workspace_id nas tabelas financeiras ---------------------------------------
-- Aportes (goal_contributions, reserve_contributions, investment_contributions)
-- nao recebem a coluna: herdam o workspace do pai.

DO $$
DECLARE
  t text;
  fam integer;
  sem_dono bigint;
BEGIN
  SELECT min(id) INTO fam FROM workspaces WHERE name = 'Família';
  IF fam IS NULL THEN
    RAISE EXCEPTION 'Workspace "Família" nao encontrado; migracao abortada.';
  END IF;

  FOREACH t IN ARRAY ARRAY[
    'categories', 'payment_methods', 'recurrences', 'transactions',
    'goals', 'reserves', 'investments'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS workspace_id integer', t);
    EXECUTE format('UPDATE %I SET workspace_id = $1 WHERE workspace_id IS NULL', t) USING fam;

    EXECUTE format('SELECT count(*) FROM %I WHERE workspace_id IS NULL', t) INTO sem_dono;
    IF sem_dono > 0 THEN
      RAISE EXCEPTION 'Tabela % ainda tem % linha(s) sem workspace_id; migracao abortada.', t, sem_dono;
    END IF;

    EXECUTE format('ALTER TABLE %I ALTER COLUMN workspace_id SET NOT NULL', t);
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT IF EXISTS %I', t, t || '_workspace_id_workspaces_id_fk');
    EXECUTE format(
      'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (workspace_id) REFERENCES workspaces(id)',
      t, t || '_workspace_id_workspaces_id_fk'
    );
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (workspace_id)', t || '_workspace_id_idx', t);
  END LOOP;
END $$;

COMMIT;
