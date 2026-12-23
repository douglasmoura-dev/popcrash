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
# Reel do Instagram (scripts/reel.mjs): ffmpeg e a voz Kokoro. Modelos conferidos por SHA-256; se algo falhar, só o Reel fica sem voz.
COPY scripts/reel/requirements.txt /tmp/reel.txt
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3-venv && rm -rf /var/lib/apt/lists/* \
 && (python3 -m venv /opt/reel/venv && /opt/reel/venv/bin/pip install --no-cache-dir --only-binary=:all: -r /tmp/reel.txt \
     && mkdir -p /opt/reel/voz && cd /opt/reel/voz \
     && base=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0 \
     && curl -fsSL --retry 3 -O "$base/kokoro-v1.0.onnx" -O "$base/voices-v1.0.bin" \
     && echo "7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5  kokoro-v1.0.onnx" | sha256sum -c - \
     && echo "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d  voices-v1.0.bin" | sha256sum -c - \
     || { echo "Voz do Reel indisponível"; rm -rf /opt/reel; })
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