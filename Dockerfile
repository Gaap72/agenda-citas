# Compila todo y deja una imagen final solo con lo necesario para ejecutar.
FROM node:24-slim AS compilar
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY compartido/package.json compartido/
COPY servidor/package.json servidor/prisma.config.ts servidor/
COPY servidor/prisma servidor/prisma
COPY web/package.json web/
RUN npm ci
COPY . .
RUN npm run build

# Aparte, para que `compilar` conserve las herramientas de migrar y sembrar.
FROM compilar AS dependencias
RUN npm prune --omit=dev

FROM node:24-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production PUERTO=3000
COPY --from=dependencias /app/node_modules node_modules
COPY --from=compilar /app/package.json ./
COPY --from=compilar /app/servidor/package.json servidor/
COPY --from=compilar /app/servidor/dist servidor/dist
COPY --from=compilar /app/web/dist web/dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT??process.env.PUERTO)+'/api/salud').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--enable-source-maps", "servidor/dist/index.js"]
