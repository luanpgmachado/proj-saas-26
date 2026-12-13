-- =============================================================================
-- dados_sinteticos_v1.sql  (DEV-439, ensaio da migracao v2.0.0)
--
-- Dados de TESTE, ficticios, para ensaiar a migracao num banco local e
-- descartavel com o schema da v1.x. Nunca rodar em producao nem numa copia
-- restaurada do backup de producao (la os dados reais ja estao no banco).
--
-- Guardas: so roda se o nome do banco comecar com "ensaio" e se o banco ainda
-- nao tiver categorias nem transacoes. Os usuarios NAO sao criados aqui: crie
-- antes com server/scripts/create-user.ts (senha com hash bcrypt de verdade).
--
-- Cobre os casos que a migracao precisa tratar: linhas em todas as tabelas
-- financeiras, transacoes ligadas a recorrencias, parceladas, sem categoria,
-- pagas e em aberto, aportes de metas/reservas/investimentos e tokens de
-- convite e de reset (com e sem usuario).
--
-- Uso: psql "<url do banco ensaio>" -v ON_ERROR_STOP=1 -f scripts/db/ensaio/dados_sinteticos_v1.sql
-- =============================================================================

SET client_min_messages = warning;

BEGIN;

DO $$
BEGIN
  IF current_database() NOT LIKE 'ensaio%' THEN
    RAISE EXCEPTION 'Banco "%" nao comeca com "ensaio"; dados sinteticos so em banco local descartavel.', current_database();
  END IF;
  IF EXISTS (SELECT 1 FROM categories) OR EXISTS (SELECT 1 FROM transactions) THEN
    RAISE EXCEPTION 'Banco ja tem dados financeiros; dados sinteticos abortados.';
  END IF;
  IF (SELECT count(*) FROM users) = 0 THEN
    RAISE EXCEPTION 'Crie os usuarios de teste antes (server/scripts/create-user.ts).';
  END IF;
END $$;

-- Categorias (12) -------------------------------------------------------------
INSERT INTO categories (name, kind, monthly_budget_cents) VALUES
  ('Salário', 'income', NULL),
  ('Freelance', 'income', NULL),
  ('Rendimentos', 'income', NULL),
  ('Moradia', 'expense', 250000),
  ('Alimentação', 'expense', 180000),
  ('Transporte', 'expense', 70000),
  ('Saúde', 'expense', 60000),
  ('Educação', 'expense', 50000),
  ('Lazer', 'expense', 40000),
  ('Vestuário', 'expense', 30000),
  ('Pets', 'expense', 25000),
  ('Outros', 'expense', NULL);

-- Metodos de pagamento (6) ----------------------------------------------------
INSERT INTO payment_methods (name, type, is_card, paid_in_month, closing_day, due_day) VALUES
  ('Dinheiro', 'cash', false, true, NULL, NULL),
  ('Pix', 'transfer', false, true, NULL, NULL),
  ('Débito', 'debit', false, true, NULL, NULL),
  ('Cartão A', 'credit_card', true, false, 15, 22),
  ('Cartão B', 'credit_card', true, false, 3, 10),
  ('Boleto', 'transfer', false, true, NULL, NULL);

-- Recorrencias (8): ativas, encerrada, pausada e uma parcelada ------------------
INSERT INTO recurrences (description, type, "group", amount_cents, category_id, payment_method_id,
                         start_date, end_date, day_of_month, installment_total, status)
SELECT r.description, r.type, r.grp, r.amount_cents,
       (SELECT id FROM categories WHERE name = r.categoria),
       (SELECT id FROM payment_methods WHERE name = r.metodo),
       r.start_date, r.end_date, r.dia, r.parcelas, r.status
FROM (VALUES
  ('Salário', 'entry', 'entry', 820000, 'Salário', 'Pix', DATE '2025-01-05', NULL::date, 5, NULL::integer, 'active'),
  ('Aluguel', 'exit', 'fixed', 190000, 'Moradia', 'Pix', DATE '2025-01-01', NULL, 1, NULL, 'active'),
  ('Condomínio', 'exit', 'fixed', 48000, 'Moradia', 'Boleto', DATE '2025-01-08', NULL, 8, NULL, 'active'),
  ('Internet', 'exit', 'fixed', 12990, 'Moradia', 'Cartão A', DATE '2025-01-10', NULL, 10, NULL, 'active'),
  ('Plano de saúde', 'exit', 'fixed', 38000, 'Saúde', 'Débito', DATE '2025-01-15', NULL, 15, NULL, 'active'),
  ('Academia', 'exit', 'fixed', 9990, 'Saúde', 'Cartão B', DATE '2025-01-12', DATE '2025-09-12', 12, NULL, 'canceled'),
  ('Streaming', 'exit', 'fixed', 5590, 'Lazer', 'Cartão A', DATE '2025-03-02', NULL, 2, NULL, 'paused'),
  ('Notebook 10x', 'exit', 'variable', 45000, 'Educação', 'Cartão B', DATE '2026-03-20', NULL, 20, 10, 'active')
) AS r(description, type, grp, amount_cents, categoria, metodo, start_date, end_date, dia, parcelas, status);

-- Transacoes geradas pelas recorrencias: jan/2025 a dez/2026 (24 meses) --------
INSERT INTO transactions (date, description, type, amount_cents, category_id, payment_method_id, "group",
                          installment_group_id, installment_index, installment_total, recurrence_id, is_paid, paid_at)
SELECT d::date,
       r.description || CASE WHEN r.installment_total IS NOT NULL
                             THEN ' (' || (row_number() OVER (PARTITION BY r.id ORDER BY d)) || '/' || r.installment_total || ')'
                             ELSE '' END,
       r.type, r.amount_cents, r.category_id, r.payment_method_id, r."group",
       CASE WHEN r.installment_total IS NOT NULL THEN 'ensaio-rec-' || r.id END,
       CASE WHEN r.installment_total IS NOT NULL THEN (row_number() OVER (PARTITION BY r.id ORDER BY d))::int END,
       r.installment_total,
       r.id,
       d::date < DATE '2026-12-01',
       CASE WHEN d::date < DATE '2026-12-01' THEN d::date END
FROM recurrences r
CROSS JOIN LATERAL generate_series(
  make_date(extract(year FROM r.start_date)::int, extract(month FROM r.start_date)::int, r.day_of_month),
  LEAST(COALESCE(r.end_date, DATE '2026-12-31'), DATE '2026-12-31',
        CASE WHEN r.installment_total IS NOT NULL
             THEN (r.start_date + make_interval(months => r.installment_total - 1))::date
             ELSE DATE '2026-12-31' END),
  interval '1 month') AS d
WHERE r.status <> 'paused' OR d < DATE '2026-06-01';

-- Gastos variaveis avulsos: 12 por mes em 24 meses (288), alguns sem categoria ---
INSERT INTO transactions (date, description, type, amount_cents, category_id, payment_method_id, "group", is_paid, paid_at)
SELECT dia,
       (ARRAY['Supermercado', 'Padaria', 'Farmácia', 'Combustível', 'Aplicativo de transporte',
              'Restaurante', 'Feira', 'Pet shop', 'Livraria', 'Roupas', 'Cinema', 'Presente'])[i],
       'exit',
       1500 + ((m * 37 + i * 911) % 30000),
       CASE WHEN i = 12 AND m % 3 = 0 THEN NULL
            ELSE (SELECT id FROM categories WHERE name =
                  (ARRAY['Alimentação', 'Alimentação', 'Saúde', 'Transporte', 'Transporte',
                         'Alimentação', 'Alimentação', 'Pets', 'Educação', 'Vestuário', 'Lazer', 'Outros'])[i]) END,
       (SELECT id FROM payment_methods WHERE name =
        (ARRAY['Cartão A', 'Débito', 'Pix', 'Débito', 'Cartão A', 'Cartão B', 'Dinheiro',
               'Cartão A', 'Cartão B', 'Cartão A', 'Pix', 'Pix'])[i]),
       'variable',
       dia < DATE '2026-12-01',
       CASE WHEN dia < DATE '2026-12-01' THEN dia END
FROM generate_series(0, 23) AS m
CROSS JOIN generate_series(1, 12) AS i
CROSS JOIN LATERAL (SELECT (DATE '2025-01-01' + make_interval(months => m) + make_interval(days => (i * 2) % 27))::date AS dia) x;

-- Entradas avulsas de freelance e rendimentos (um a cada 2 meses) ---------------
INSERT INTO transactions (date, description, type, amount_cents, category_id, payment_method_id, "group", is_paid, paid_at)
SELECT dia, CASE WHEN m % 4 = 0 THEN 'Projeto freelance' ELSE 'Rendimento da reserva' END,
       'entry', CASE WHEN m % 4 = 0 THEN 180000 ELSE 4200 END,
       (SELECT id FROM categories WHERE name = CASE WHEN m % 4 = 0 THEN 'Freelance' ELSE 'Rendimentos' END),
       (SELECT id FROM payment_methods WHERE name = 'Pix'),
       'entry', true, dia
FROM generate_series(0, 22, 2) AS m
CROSS JOIN LATERAL (SELECT (DATE '2025-01-20' + make_interval(months => m))::date AS dia) x;

-- Compra parcelada avulsa (sem recorrencia), 6x --------------------------------
INSERT INTO transactions (date, description, type, amount_cents, category_id, payment_method_id, "group",
                          installment_group_id, installment_index, installment_total, is_paid, paid_at)
SELECT (DATE '2026-08-22' + make_interval(months => p - 1))::date,
       'Geladeira (' || p || '/6)', 'exit', 58300,
       (SELECT id FROM categories WHERE name = 'Moradia'),
       (SELECT id FROM payment_methods WHERE name = 'Cartão A'),
       'variable', 'ensaio-geladeira', p, 6,
       p <= 4, CASE WHEN p <= 4 THEN (DATE '2026-08-22' + make_interval(months => p - 1))::date END
FROM generate_series(1, 6) AS p;

-- Metas, reservas e investimentos com aportes ---------------------------------
INSERT INTO goals (name, target_cents) VALUES
  ('Viagem de férias', 1200000), ('Troca do carro', 4500000), ('Curso de inglês', 600000);
INSERT INTO goal_contributions (goal_id, date, amount_cents)
SELECT g.id, (DATE '2025-02-10' + make_interval(months => m))::date, 25000 + g.id * 5000
FROM goals g CROSS JOIN generate_series(0, 17) AS m;

INSERT INTO reserves (name) VALUES ('Reserva de Emergência'), ('Reserva do IPVA');
INSERT INTO reserve_contributions (reserve_id, date, amount_cents)
SELECT r.id, (DATE '2025-01-25' + make_interval(months => m))::date, CASE WHEN m = 7 THEN -60000 ELSE 40000 END
FROM reserves r CROSS JOIN generate_series(0, 22) AS m;

INSERT INTO investments (name) VALUES ('Tesouro Selic'), ('CDB 110%'), ('Fundo imobiliário');
INSERT INTO investment_contributions (investment_id, date, amount_cents)
SELECT i.id, (DATE '2025-01-28' + make_interval(months => m))::date, 30000 + i.id * 10000
FROM investments i CROSS JOIN generate_series(0, 23) AS m;

-- Tokens: convite resgatado, convite pendente, reset usado e reset expirado ------
-- Hashes sao valores ficticios (nao correspondem a nenhum token valido).
INSERT INTO tokens (email, token_hash, type, user_id, created_by_user_id, expires_at, used_at)
SELECT 'convite-resgatado@ensaio.invalid', repeat('a', 64), 'invite', NULL::integer, min(id), now() - interval '30 days', now() - interval '31 days' FROM users
UNION ALL
SELECT 'convite-pendente@ensaio.invalid', repeat('b', 64), 'invite', NULL, min(id), now() + interval '6 days', NULL FROM users
UNION ALL
SELECT u.email, repeat('c', 64), 'reset', u.id, NULL::integer, now() - interval '10 days', now() - interval '10 days 1 hour'
FROM (SELECT * FROM users ORDER BY id DESC LIMIT 1) u
UNION ALL
SELECT u.email, repeat('d', 64), 'reset', u.id, NULL, now() - interval '1 day', NULL
FROM (SELECT * FROM users ORDER BY id LIMIT 1) u;

COMMIT;
