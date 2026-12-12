-- Verificacao pos-migracao 0001 (somente leitura). Toda linha "problemas" deve ser 0.
--   psql "<url>" -f scripts/db/verificar_0001.sql
SELECT 'linhas financeiras sem workspace' AS verificacao,
  (SELECT count(*) FROM categories WHERE workspace_id IS NULL)
  + (SELECT count(*) FROM payment_methods WHERE workspace_id IS NULL)
  + (SELECT count(*) FROM recurrences WHERE workspace_id IS NULL)
  + (SELECT count(*) FROM transactions WHERE workspace_id IS NULL)
  + (SELECT count(*) FROM goals WHERE workspace_id IS NULL)
  + (SELECT count(*) FROM reserves WHERE workspace_id IS NULL)
  + (SELECT count(*) FROM investments WHERE workspace_id IS NULL) AS problemas
UNION ALL
SELECT 'linhas financeiras fora do workspace Familia',
  (SELECT count(*) FROM categories WHERE workspace_id <> (SELECT min(id) FROM workspaces WHERE name = 'Família'))
  + (SELECT count(*) FROM payment_methods WHERE workspace_id <> (SELECT min(id) FROM workspaces WHERE name = 'Família'))
  + (SELECT count(*) FROM recurrences WHERE workspace_id <> (SELECT min(id) FROM workspaces WHERE name = 'Família'))
  + (SELECT count(*) FROM transactions WHERE workspace_id <> (SELECT min(id) FROM workspaces WHERE name = 'Família'))
  + (SELECT count(*) FROM goals WHERE workspace_id <> (SELECT min(id) FROM workspaces WHERE name = 'Família'))
  + (SELECT count(*) FROM reserves WHERE workspace_id <> (SELECT min(id) FROM workspaces WHERE name = 'Família'))
  + (SELECT count(*) FROM investments WHERE workspace_id <> (SELECT min(id) FROM workspaces WHERE name = 'Família'))
UNION ALL
SELECT 'usuarios sem vinculo',
  (SELECT count(*) FROM users u WHERE NOT EXISTS (SELECT 1 FROM workspace_members m WHERE m.user_id = u.id))
UNION ALL
SELECT 'workspaces com membros e sem owner',
  (SELECT count(*) FROM workspaces w
   WHERE EXISTS (SELECT 1 FROM workspace_members m WHERE m.workspace_id = w.id)
     AND NOT EXISTS (SELECT 1 FROM workspace_members m WHERE m.workspace_id = w.id AND m.role = 'owner'))
UNION ALL
SELECT 'usuarios com status fora de active/blocked',
  (SELECT count(*) FROM users WHERE status NOT IN ('active', 'blocked'));

-- Resumo informativo: workspaces e quantidade de membros por papel.
SELECT w.id, w.name, m.role, count(m.id) AS membros
FROM workspaces w
LEFT JOIN workspace_members m ON m.workspace_id = w.id
GROUP BY w.id, w.name, m.role
ORDER BY w.id, m.role;
