#!/usr/bin/env bash
# =============================================================================
# ensaio_migracao.sh  (DEV-439, release v2.0.0)
#
# Ensaia a migracao v2.0.0 num banco LOCAL e descartavel: conta linhas antes,
# aplica todos os migrations/NNNN_*.sql em ordem, aplica de novo (idempotencia),
# conta de novo, compara e roda as verificacoes. Para no primeiro erro.
#
# Nunca aponte para producao. O script recusa host que nao seja local e exige
# ENSAIO_COPIA_LOCAL=1 para confirmar que o banco e uma copia descartavel.
#
# Uso (na raiz do repositorio, ou dentro do container com o repo montado):
#   ENSAIO_COPIA_LOCAL=1 bash scripts/db/ensaio/ensaio_migracao.sh "postgres://postgres@localhost:5432/ensaio" [pasta_saida]
#
# Saida: pasta com contagem_antes.txt, contagem_depois.txt, verificar_0001.txt, verificar_0004.txt,
# schema_antes.sql, schema_depois.sql e ensaio.log. Codigo 0 = ensaio OK.
# =============================================================================
set -euo pipefail

URL="${1:-}"
SAIDA="${2:-./ensaio-$(date +%Y%m%d-%H%M%S)}"
RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"

falha() { echo "ENSAIO FALHOU: $*" >&2; exit 1; }

[ -n "$URL" ] || falha "informe a URL do banco local. Ex.: postgres://postgres@localhost:5432/ensaio"
[ "${ENSAIO_COPIA_LOCAL:-}" = "1" ] || falha "defina ENSAIO_COPIA_LOCAL=1 para confirmar que o banco e uma copia local descartavel."

# Host da URL: so localhost, 127.0.0.1, ::1 ou socket local.
HOST="$(printf '%s' "$URL" | sed -E 's#^[a-z]+://([^@/]*@)?(\[[^]]*\]|[^:/?]*).*#\2#')"
case "$HOST" in
  ""|localhost|127.0.0.1|"[::1]") ;;
  *) falha "host '$HOST' nao e local. Este script so roda contra copia local." ;;
esac
# Parametros que trocam o host na query string (?host=...) ou PGHOST remoto tambem sao recusados.
case "$URL" in
  *host=*|*hostaddr=*|*service=*) falha "a URL nao pode trocar o host por parametro (host=, hostaddr=, service=)." ;;
esac
if [ -z "$HOST" ] && [ -n "${PGHOST:-}" ]; then
  case "$PGHOST" in
    /*|localhost|127.0.0.1|::1) ;;
    *) falha "PGHOST='$PGHOST' nao e local." ;;
  esac
fi

command -v psql >/dev/null || falha "psql nao encontrado."
command -v pg_dump >/dev/null || falha "pg_dump nao encontrado."

mkdir -p "$SAIDA"
LOG="$SAIDA/ensaio.log"
: > "$LOG"
log() { echo "[$(date +%H:%M:%S)] $*" | tee -a "$LOG"; }

PSQL=(psql "$URL" -X -v ON_ERROR_STOP=1 -q)

BANCO="$("${PSQL[@]}" -At -c "select current_database() || ' em ' || version()")" || falha "nao conectou no banco (ver mensagem do psql acima)."
log "Banco: $BANCO"

log "1/7 Schema e contagem ANTES"
pg_dump "$URL" -s --no-owner --no-privileges > "$SAIDA/schema_antes.sql"
"${PSQL[@]}" -At -F '|' -f "$RAIZ/scripts/db/contagem_linhas.sql" > "$SAIDA/contagem_antes.txt"
cat "$SAIDA/contagem_antes.txt" | tee -a "$LOG"
USUARIOS="$("${PSQL[@]}" -At -c "select count(*) from users")"

mapfile -t MIGRACOES < <(ls "$RAIZ"/migrations/[0-9][0-9][0-9][0-9]_*.sql | sort)
[ "${#MIGRACOES[@]}" -gt 0 ] || falha "nenhum migrations/NNNN_*.sql encontrado."

log "2/7 Aplicando ${#MIGRACOES[@]} migracao(oes) em ordem"
for f in "${MIGRACOES[@]}"; do
  ini=$(date +%s%N)
  "${PSQL[@]}" -f "$f" >> "$LOG" 2>&1 || falha "erro ao aplicar $(basename "$f") (ver $LOG)"
  log "   $(basename "$f") OK em $(( ($(date +%s%N) - ini) / 1000000 )) ms"
done

log "3/7 Aplicando de novo (idempotencia)"
for f in "${MIGRACOES[@]}"; do
  "${PSQL[@]}" -f "$f" >> "$LOG" 2>&1 || falha "reaplicar $(basename "$f") deu erro (ver $LOG)"
  log "   $(basename "$f") reaplicado sem erro"
done

log "4/7 Contagem DEPOIS e comparacao"
"${PSQL[@]}" -At -F '|' -f "$RAIZ/scripts/db/contagem_linhas.sql" > "$SAIDA/contagem_depois.txt"
if diff -u "$SAIDA/contagem_antes.txt" "$SAIDA/contagem_depois.txt" >> "$LOG"; then
  log "   contagens iguais nas 12 tabelas"
else
  falha "contagens diferentes antes/depois (ver $LOG)"
fi

log "5/7 Verificacoes da 0001 e da 0004 (toda linha 'problemas' = 0)"
"${PSQL[@]}" -At -F '|' -f "$RAIZ/scripts/db/verificar_0001.sql" > "$SAIDA/verificar_0001.txt"
cat "$SAIDA/verificar_0001.txt" | tee -a "$LOG"
# As 5 primeiras linhas sao as verificacoes; as demais, o resumo por workspace.
PROBLEMAS="$(head -n 5 "$SAIDA/verificar_0001.txt" | awk -F'|' '$2 != 0' )"
[ -z "$PROBLEMAS" ] || falha "verificacao com problemas: $PROBLEMAS"
# Verificacoes da 0004 (grupos de acesso, DEV-443), quando a migracao esta na pasta.
if [ -f "$RAIZ/migrations/0004_grupos_de_acesso.sql" ]; then
  "${PSQL[@]}" -At -F '|' -f "$RAIZ/scripts/db/verificar_0004.sql" > "$SAIDA/verificar_0004.txt"
  cat "$SAIDA/verificar_0004.txt" | tee -a "$LOG"
  # As 7 primeiras linhas sao as verificacoes; as demais, o resumo por grupo.
  PROBLEMAS="$(head -n 7 "$SAIDA/verificar_0004.txt" | awk -F'|' '$2 != 0' )"
  [ -z "$PROBLEMAS" ] || falha "verificacao da 0004 com problemas: $PROBLEMAS"
fi

log "6/7 Tabelas novas"
WS="$("${PSQL[@]}" -At -c "select count(*) from workspaces")"
MEMBROS="$("${PSQL[@]}" -At -c "select count(*) from workspace_members")"
OWNERS="$("${PSQL[@]}" -At -c "select count(*) from workspace_members where role = 'owner'")"
log "   workspaces=$WS workspace_members=$MEMBROS (owners=$OWNERS) users=$USUARIOS"
[ "$WS" = "1" ] || falha "esperado 1 workspace, veio $WS"
[ "$MEMBROS" = "$USUARIOS" ] || falha "membros ($MEMBROS) diferente de usuarios ($USUARIOS)"
if [ "$USUARIOS" -gt 0 ]; then
  [ "$OWNERS" -ge 1 ] || falha "workspace com membros e sem owner"
fi
if [ "$("${PSQL[@]}" -At -c "select to_regclass('public.refresh_tokens') is not null")" = "t" ]; then
  log "   refresh_tokens=$("${PSQL[@]}" -At -c "select count(*) from refresh_tokens") (esperado 0 logo apos a migracao)"
fi

log "7/7 Schema DEPOIS"
pg_dump "$URL" -s --no-owner --no-privileges > "$SAIDA/schema_depois.sql"

log "ENSAIO OK. Arquivos em $SAIDA"
