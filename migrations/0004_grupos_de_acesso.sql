-- v2.x / DEV-443: grupos de acesso e permissoes por workspace.
--   - Tabelas access_groups, access_group_permissions e user_access_groups.
--   - Colunas novas em tokens (workspace_id, group_id, workspace_name): convite com
--     workspace e grupo de destino, ou para um workspace novo.
--   - Grupos iniciais em todo workspace: Administrador (tudo), Membro (financeiro) e
--     Leitor (so leitura), marcados is_system.
--   - Cada membro sem grupo entra num grupo: dono (owner) ou admin da plataforma no
--     Administrador, os demais no Membro. Assim ninguem perde acesso na virada.
--   - Convites pendentes antigos ganham o workspace de quem convidou e o grupo Membro.
-- Coberto pela excecao aprovada em 2026-12-12 (docs/canonicos/RUNBOOK.md, item 3).
-- Em producao, so o Luan executa, numa janela com o OK dele, depois do backup e do
-- ensaio, depois da 0001 (workspaces). Rodar ANTES de subir o codigo da DEV-443:
-- o codigo novo consulta os grupos em toda rota. O codigo anterior funciona com o banco
-- ja migrado (colunas novas sao opcionais e ele nao le as tabelas novas).
-- Idempotente: rodar de novo nao altera nada. Nao altera nem apaga dados existentes.

SET client_min_messages = warning;

BEGIN;

-- 1. Tabelas. Nomes de constraints e indices iguais aos que o drizzle gera a partir de
--    shared/schema.ts.
CREATE TABLE IF NOT EXISTS access_groups (
  id serial PRIMARY KEY,
  workspace_id integer NOT NULL,
  name varchar(100) NOT NULL,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT access_groups_workspace_id_workspaces_id_fk FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  CONSTRAINT access_groups_workspace_id_name_unique UNIQUE (workspace_id, name)
);

CREATE TABLE IF NOT EXISTS access_group_permissions (
  id serial PRIMARY KEY,
  group_id integer NOT NULL,
  permission varchar(50) NOT NULL,
  CONSTRAINT access_group_permissions_group_id_access_groups_id_fk FOREIGN KEY (group_id) REFERENCES access_groups(id) ON DELETE CASCADE,
  CONSTRAINT access_group_permissions_group_id_permission_unique UNIQUE (group_id, permission)
);

CREATE TABLE IF NOT EXISTS user_access_groups (
  id serial PRIMARY KEY,
  user_id integer NOT NULL,
  group_id integer NOT NULL,
  CONSTRAINT user_access_groups_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT user_access_groups_group_id_access_groups_id_fk FOREIGN KEY (group_id) REFERENCES access_groups(id) ON DELETE CASCADE,
  CONSTRAINT user_access_groups_user_id_group_id_unique UNIQUE (user_id, group_id)
);

CREATE INDEX IF NOT EXISTS user_access_groups_group_id_idx ON user_access_groups (group_id);

-- 2. Colunas novas em tokens (todas opcionais).
ALTER TABLE tokens ADD COLUMN IF NOT EXISTS workspace_id integer;
ALTER TABLE tokens ADD COLUMN IF NOT EXISTS group_id integer;
ALTER TABLE tokens ADD COLUMN IF NOT EXISTS workspace_name varchar(255);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tokens_workspace_id_workspaces_id_fk') THEN
    ALTER TABLE tokens ADD CONSTRAINT tokens_workspace_id_workspaces_id_fk
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tokens_group_id_access_groups_id_fk') THEN
    ALTER TABLE tokens ADD CONSTRAINT tokens_group_id_access_groups_id_fk
      FOREIGN KEY (group_id) REFERENCES access_groups(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 3. Grupos iniciais em todo workspace. As permissoes so entram no grupo criado agora:
--    reaplicar nao desfaz o que o admin mudou depois nos grupos Membro e Leitor.
--    Catalogo igual ao de shared/permissoes.ts.
WITH recursos(recurso) AS (
  VALUES ('categories'), ('payment_methods'), ('transactions'), ('recurrences'),
         ('goals'), ('reserve'), ('investments')
),
iniciais(name) AS (
  VALUES ('Administrador'), ('Membro'), ('Leitor')
),
novos AS (
  INSERT INTO access_groups (workspace_id, name, is_system)
  SELECT w.id, i.name, true
  FROM workspaces w CROSS JOIN iniciais i
  ON CONFLICT (workspace_id, name) DO NOTHING
  RETURNING id, name
)
INSERT INTO access_group_permissions (group_id, permission)
SELECT n.id, p.permission
FROM novos n
JOIN (
  SELECT 'Administrador' AS grupo, recurso || '.read' AS permission FROM recursos
  UNION ALL SELECT 'Administrador', recurso || '.write' FROM recursos
  UNION ALL SELECT 'Administrador', 'access.manage'
  UNION ALL SELECT 'Membro', recurso || '.read' FROM recursos
  UNION ALL SELECT 'Membro', recurso || '.write' FROM recursos
  UNION ALL SELECT 'Leitor', recurso || '.read' FROM recursos
) p ON p.grupo = n.name
ON CONFLICT (group_id, permission) DO NOTHING;

-- 4. Membro sem nenhum grupo no proprio workspace: dono ou admin da plataforma vai para
--    o Administrador, os demais para o Membro.
INSERT INTO user_access_groups (user_id, group_id)
SELECT m.user_id, g.id
FROM workspace_members m
JOIN users u ON u.id = m.user_id
JOIN access_groups g
  ON g.workspace_id = m.workspace_id
 AND g.is_system
 AND g.name = CASE WHEN m.role = 'owner' OR u.is_admin THEN 'Administrador' ELSE 'Membro' END
WHERE NOT EXISTS (
  SELECT 1
  FROM user_access_groups ug
  JOIN access_groups g2 ON g2.id = ug.group_id
  WHERE ug.user_id = m.user_id AND g2.workspace_id = m.workspace_id
)
ON CONFLICT (user_id, group_id) DO NOTHING;

-- 5. Convites pendentes sem destino: workspace de quem convidou (ou o unico workspace,
--    se quem convidou nao tem vinculo) e grupo Membro.
UPDATE tokens t
SET workspace_id = destino.workspace_id,
    group_id = (
      SELECT g.id FROM access_groups g
      WHERE g.workspace_id = destino.workspace_id AND g.is_system AND g.name = 'Membro'
    )
FROM (
  SELECT t2.id AS token_id,
         COALESCE(
           (SELECT m.workspace_id FROM workspace_members m WHERE m.user_id = t2.created_by_user_id ORDER BY m.id LIMIT 1),
           (SELECT min(w.id) FROM workspaces w HAVING count(*) = 1)
         ) AS workspace_id
  FROM tokens t2
  WHERE t2.type = 'invite' AND t2.used_at IS NULL AND t2.workspace_id IS NULL AND t2.workspace_name IS NULL
) destino
WHERE t.id = destino.token_id AND destino.workspace_id IS NOT NULL;

COMMIT;

-- Verificacao: scripts/db/verificar_0004.sql (toda linha "problemas" = 0).
-- Rollback (plano B, so com aprovacao do Luan na hora; apaga grupos e vinculos):
--   migrations/rollback/0004_grupos_de_acesso_down.sql (rodar antes dos rollbacks da 0003, 0002 e 0001).
