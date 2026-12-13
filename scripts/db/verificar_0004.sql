-- Verificacao pos-migracao 0004 (DEV-443, somente leitura). Toda linha "problemas" deve ser 0.
--   psql "<url>" -f scripts/db/verificar_0004.sql
SELECT 'workspaces sem os 3 grupos padrao' AS verificacao,
  (SELECT count(*) FROM workspaces w
   WHERE (SELECT count(*) FROM access_groups g
          WHERE g.workspace_id = w.id AND g.is_system AND g.name IN ('Administrador', 'Membro', 'Leitor')) <> 3) AS problemas
UNION ALL
SELECT 'grupo Administrador sem o catalogo inteiro (15 permissoes)',
  (SELECT count(*) FROM access_groups g
   WHERE g.is_system AND g.name = 'Administrador'
     AND (SELECT count(*) FROM access_group_permissions p WHERE p.group_id = g.id) <> 15)
UNION ALL
SELECT 'membros sem grupo no proprio workspace',
  (SELECT count(*) FROM workspace_members m
   WHERE NOT EXISTS (
     SELECT 1 FROM user_access_groups ug JOIN access_groups g ON g.id = ug.group_id
     WHERE ug.user_id = m.user_id AND g.workspace_id = m.workspace_id))
UNION ALL
SELECT 'workspaces com membros e sem membro no Administrador',
  (SELECT count(*) FROM workspaces w
   WHERE EXISTS (SELECT 1 FROM workspace_members m WHERE m.workspace_id = w.id)
     AND NOT EXISTS (
       SELECT 1 FROM workspace_members m
       JOIN user_access_groups ug ON ug.user_id = m.user_id
       JOIN access_groups g ON g.id = ug.group_id AND g.workspace_id = m.workspace_id
       WHERE m.workspace_id = w.id AND g.is_system AND g.name = 'Administrador'))
UNION ALL
SELECT 'vinculos a grupo de outro workspace',
  (SELECT count(*) FROM user_access_groups ug
   JOIN access_groups g ON g.id = ug.group_id
   WHERE NOT EXISTS (SELECT 1 FROM workspace_members m WHERE m.user_id = ug.user_id AND m.workspace_id = g.workspace_id))
UNION ALL
SELECT 'permissoes fora do catalogo',
  (SELECT count(*) FROM access_group_permissions
   WHERE permission <> 'access.manage'
     AND permission NOT IN (
       SELECT r || '.' || a
       FROM (VALUES ('categories'), ('payment_methods'), ('transactions'), ('recurrences'),
                    ('goals'), ('reserve'), ('investments')) rr(r)
       CROSS JOIN (VALUES ('read'), ('write')) aa(a)))
UNION ALL
SELECT 'convites pendentes sem workspace de destino',
  (SELECT count(*) FROM tokens
   WHERE type = 'invite' AND used_at IS NULL AND workspace_id IS NULL AND workspace_name IS NULL);

-- Resumo informativo: grupos por workspace, permissoes e membros.
SELECT g.workspace_id, g.name, g.is_system,
  (SELECT count(*) FROM access_group_permissions p WHERE p.group_id = g.id) AS permissoes,
  (SELECT count(*) FROM user_access_groups ug WHERE ug.group_id = g.id) AS membros
FROM access_groups g
ORDER BY g.workspace_id, g.is_system DESC, g.id;
