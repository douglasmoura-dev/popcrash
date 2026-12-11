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
FROM node:20-alpine AS worker
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY scripts ./scripts
COPY db ./db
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