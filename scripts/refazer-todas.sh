#!/bin/sh
# REFAZER dos blocos A2UI de todas as matérias publicadas (pedido do Douglas, 14/12), um post por vez.
# Retomável dentro do mesmo container: guarda o que já fez em $D/feitos (o /tmp some no redeploy; aí recomeça).
# Post que falha fica no log ("falha:") e não é tentado de novo nesta rodada.
# Roda pela tarefa do Coolify "refazer-todas" (sh scripts/refazer-todas.sh); para antes do timeout da tarefa.
D=${REFAZER_DIR:-/tmp/refazer-a2ui}
LIMITE=${REFAZER_LIMITE_S:-3000}
mkdir -p "$D"
if [ ! -s "$D/ids" ]; then
  # REFAZER_ANTES (ISO): só posts sem mudança depois dessa hora (retoma após redeploy sem refazer o que já ganhou blocos).
  ANTES=${REFAZER_ANTES:-2100-01-01T00:00Z} node -e 'const p=require("postgres")(process.env.DATABASE_URL);p.unsafe("select id from posts where status::text=$1 and updated_at < $2 order by id desc",["published",process.env.ANTES]).then(r=>{for(const x of r)console.log(x.id)}).finally(()=>p.end())' > "$D/ids"
fi
S=$(date +%s)
for i in $(cat "$D/ids"); do
  [ $(( $(date +%s) - S )) -gt "$LIMITE" ] && break
  grep -qx "$i" "$D/feitos" 2>/dev/null && continue
  REFAZER=1 REFAZER_SO=blocos REFAZER_IDS="$i" REFAZER_GAP_MS=1000 VISUAL_AGENT=off node scripts/fill-news.mjs > "$D/o" 2>&1 || echo "$i falha: $(tail -c 200 "$D/o" | tr '\n' ' ')" >> "$D/log"
  grep -q 'outra exec' "$D/o" && continue
  grep -h 'blocos\]' "$D/o" | sed "s/^/$i /" >> "$D/log"
  echo "$i" >> "$D/feitos"
done
echo "ids $(wc -l < "$D/ids") feitos $(wc -l < "$D/feitos") com_blocos $(grep -c adicionados "$D/log") sem_blocos $(grep -c 'sem blocos' "$D/log") falhas $(grep -c ' falha: ' "$D/log")"
tail -c 4000 "$D/log"
