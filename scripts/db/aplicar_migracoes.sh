#!/bin/sh
# =============================================================================
# aplicar_migracoes.sh  (DEV-439, release v2.0.0)
#
# Aplica, em ordem crescente, todos os arquivos NNNN_*.sql de uma pasta de
# migracoes. Para no primeiro erro. Serve para a 0001 e a 0002 de hoje e para
# as proximas (0003 da DEV-445 e seguintes) sem mudar o script.
#
# Cada migracao e uma transacao unica e idempotente (migrations/README.md):
# as que ja foram aplicadas rodam de novo sem alterar nada, e uma que falha e
# desfeita inteira. Por isso "aplicar as pendentes" = aplicar todas em ordem.
#
# Feito para rodar DENTRO do container do Postgres (so precisa de sh e psql).
# Usa PGUSER/PGDATABASE; se nao existirem, usa POSTGRES_USER/POSTGRES_DB do
# proprio container. Exige CONFIRMO_BANCO com o nome do banco, para nao rodar
# no banco errado por engano.
#
# Uso:
#   CONFIRMO_BANCO=<nome_do_banco> sh aplicar_migracoes.sh <pasta_migrations>
#   sh aplicar_migracoes.sh <pasta_migrations> --listar    # so mostra a ordem
#
# Codigo 0 = todas aplicadas. Codigo 1 = parou; a mensagem diz em qual arquivo.
# Em producao so o Luan executa, na janela da DEV-442
# (docs/MIGRACAO_V2_PRODUCAO.md).
# =============================================================================
set -eu

PASTA="${1:-}"
MODO="${2:-}"

falha() { echo "PAROU: $*" >&2; exit 1; }
agora() { date -u +%H:%M:%S; }

[ -n "$PASTA" ] || falha "informe a pasta das migracoes. Ex.: sh aplicar_migracoes.sh /tmp/v2/migrations"
[ -d "$PASTA" ] || falha "pasta '$PASTA' nao existe."

# Arquivos NNNN_*.sql no primeiro nivel da pasta (a subpasta rollback/ fica de fora), em ordem.
ARQUIVOS="$(find "$PASTA" -maxdepth 1 -type f -name '[0-9][0-9][0-9][0-9]_*.sql' | LC_ALL=C sort)"
[ -n "$ARQUIVOS" ] || falha "nenhum arquivo NNNN_*.sql em '$PASTA'."

echo "Migracoes encontradas, na ordem em que serao aplicadas:"
for f in $ARQUIVOS; do echo "  $(basename "$f")"; done

[ "$MODO" = "--listar" ] && exit 0

export PGUSER="${PGUSER:-${POSTGRES_USER:-}}"
export PGDATABASE="${PGDATABASE:-${POSTGRES_DB:-}}"
[ -n "$PGUSER" ] || falha "defina PGUSER (ou rode dentro do container do Postgres, que tem POSTGRES_USER)."
[ -n "$PGDATABASE" ] || falha "defina PGDATABASE (ou rode dentro do container do Postgres, que tem POSTGRES_DB)."

BANCO="$(psql -X -At -v ON_ERROR_STOP=1 -c 'select current_database()')" \
  || falha "nao conectou ao banco '$PGDATABASE' com o usuario '$PGUSER'."
[ -n "${CONFIRMO_BANCO:-}" ] || falha "defina CONFIRMO_BANCO=$BANCO para confirmar o banco."
[ "$CONFIRMO_BANCO" = "$BANCO" ] || falha "CONFIRMO_BANCO='$CONFIRMO_BANCO' mas o banco conectado e '$BANCO'. Nada foi aplicado."

echo "[$(agora)] Banco: $BANCO"
for f in $ARQUIVOS; do
  nome="$(basename "$f")"
  inicio="$(date +%s)"
  if psql -X -q -v ON_ERROR_STOP=1 -f "$f"; then
    echo "[$(agora)] $nome OK ($(( $(date +%s) - inicio )) s)"
  else
    falha "$nome falhou e foi desfeito (transacao). As anteriores continuam aplicadas. Nao siga para o redeploy: veja o rollback em docs/MIGRACAO_V2_PRODUCAO.md."
  fi
done
echo "[$(agora)] MIGRACOES OK: todas as migracoes da pasta estao aplicadas em $BANCO."
