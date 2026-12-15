#!/bin/sh
# REFAZER dos blocos A2UI de todas as matérias publicadas (pedido do Douglas, 14/12), um post por vez.
# REFAZER_DRY=1 simula (loga antes -> depois, não grava). Rollback: node scripts/posts-admin.mjs a2ui-rollback <ids>.
# Retomável dentro do mesmo container: guarda o que já fez em $D/feitos (o /tmp some no redeploy; aí recomeça).
# Post que falha fica no log ("falha:") e não é tentado de novo nesta rodada.
# Roda pela tarefa do Coolify "refazer-todas" (sh scripts/refazer-todas.sh); para antes do timeout da tarefa.
D=${REFAZER_DIR:-/tmp/refazer-a2ui}
LIMITE=${REFAZER_LIMITE_S:-3000}
mkdir -p "$D"
if [ ! -s "$D/ids" ]; then
  # #273: fila priorizada (sem bloco e com mais números primeiro), sem as já refeitas na versão atual do motor.
  # Idempotente: depois de um redeploy, a fila nova já pula o que foi refeito (a marca fica no content).
  node scripts/refazer-fila.mjs > "$D/ids"
fi
S=$(date +%s)
for i in $(cat "$D/ids"); do
  [ $(( $(date +%s) - S )) -gt "$LIMITE" ] && break
  grep -qx "$i" "$D/feitos" 2>/dev/null && continue
  REFAZER=1 REFAZER_SO=blocos REFAZER_IDS="$i" REFAZER_GAP_MS=1000 VISUAL_AGENT=off node scripts/fill-news.mjs > "$D/o" 2>&1 || echo "$i falha: $(tail -c 200 "$D/o" | tr '\n' ' ')" >> "$D/log"
  grep -q 'outra exec' "$D/o" && continue
  grep -h -e 'blocos\]' -e 'simulação' -e 'telemetria' "$D/o" | sed "s/^/$i /" >> "$D/log"
  # O fill-news sai com 0 mesmo quando o post falha (erro só no log): só conta como feito com resultado no log;
  # o resto fica para a próxima execução da tarefa.
  if grep -q -e 'adicionados em' -e 'sem blocos para' -e 'simulação post' "$D/o"; then echo "$i" >> "$D/feitos"
  else echo "$i falha: $(grep -h 'blocos\]' "$D/o" | tail -c 200 | tr '\n' ' ')" >> "$D/log"; fi
done
echo "ids $(wc -l < "$D/ids") feitos $(wc -l < "$D/feitos") com_blocos $(grep -c adicionados "$D/log") simulados $(grep -c simulação "$D/log") sem_blocos $(grep -c 'sem blocos' "$D/log") falhas $(grep -c ' falha: ' "$D/log")"
tail -c 4000 "$D/log"
