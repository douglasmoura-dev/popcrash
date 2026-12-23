FROM node:20-alpine AS base
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .

FROM base AS development
CMD ["npm", "run", "dev"]

FROM base AS build
RUN npm run build

# Só o fill-news, sem build do Next (leve para a CPU do VPS). No Coolify: Dockerfile target = worker.
# Debian (não alpine): o Real-ESRGAN (ampliação de capa, último recurso) precisa de glibc e Vulkan.
# Sem placa de vídeo, o Vulkan roda em CPU (lavapipe, do mesa). Se o download falhar, a ampliação só fica desligada.
FROM node:20-bookworm-slim AS worker
# O zip só é instalado se bater com REALESRGAN_SHA256 (variável de build no Coolify); sem o hash, a ampliação fica desligada.
ARG REALESRGAN_ZIP=https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-ubuntu.zip
ARG REALESRGAN_SHA256=
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl unzip libvulkan1 mesa-vulkan-drivers libgomp1 \
 && (test -n "$REALESRGAN_SHA256" && curl -fsSL "$REALESRGAN_ZIP" -o /tmp/r.zip \
     && echo "$REALESRGAN_SHA256  /tmp/r.zip" | sha256sum -c - && unzip -q /tmp/r.zip -d /tmp/r \
     && bin=$(find /tmp/r -name realesrgan-ncnn-vulkan -type f | head -1) \
     && mkdir -p /opt/realesrgan && cp -r "$(dirname "$bin")"/. /opt/realesrgan/ \
     && chmod +x /opt/realesrgan/realesrgan-ncnn-vulkan \
     || echo "Real-ESRGAN indisponível: ampliação de capa desligada") \
 && rm -rf /tmp/r /tmp/r.zip /var/lib/apt/lists/*
# Reel do Instagram (scripts/reel.mjs): só o ffmpeg. A voz é a Aria, posta depois no Muse.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY scripts ./scripts
COPY db ./db
# Sem root: o Node e o Real-ESRGAN rodam com o usuário node da imagem.
USER node
CMD ["node", "scripts/worker.mjs"]

FROM node:20-alpine AS production
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/db ./db
CMD ["npm", "run", "start"]