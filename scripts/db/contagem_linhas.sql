-- Contagem de linhas por tabela (somente leitura).
-- Uso no ensaio da migracao (DEV-439): rodar antes e depois e comparar.
--   psql "<url>" -f scripts/db/contagem_linhas.sql
-- Contagem exata com count(*); nao usa estatisticas do Postgres.
SELECT 'categories' AS tabela, count(*) AS linhas FROM categories
UNION ALL SELECT 'payment_methods', count(*) FROM payment_methods
UNION ALL SELECT 'recurrences', count(*) FROM recurrences
UNION ALL SELECT 'transactions', count(*) FROM transactions
UNION ALL SELECT 'goals', count(*) FROM goals
UNION ALL SELECT 'goal_contributions', count(*) FROM goal_contributions
UNION ALL SELECT 'reserves', count(*) FROM reserves
UNION ALL SELECT 'reserve_contributions', count(*) FROM reserve_contributions
UNION ALL SELECT 'investments', count(*) FROM investments
UNION ALL SELECT 'investment_contributions', count(*) FROM investment_contributions
UNION ALL SELECT 'users', count(*) FROM users
UNION ALL SELECT 'tokens', count(*) FROM tokens
ORDER BY tabela;
