# Build stage
FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
ENV DATABASE_URL="postgresql://placeholder:placeholder@localhost:5432/placeholder"
RUN npx prisma generate
RUN npm run build
RUN cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/

# The same Prisma version as the app, installed on its own
FROM node:20-alpine AS prisma-cli

WORKDIR /prisma-cli
COPY package.json /tmp/app.json
RUN npm install --no-audit --no-fund "prisma@$(node -p "require('/tmp/app.json').devDependencies.prisma")"
COPY prisma ./prisma
COPY prisma.config.ts ./

# Production stage
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=builder /app/.next/standalone ./
# The Prisma CLI, for the schema push at startup. It has too many dependencies to copy one by one,
# so it gets its own folder, apart from the app's node_modules.
COPY --from=prisma-cli /prisma-cli /prisma-cli

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh
ENTRYPOINT ["./docker-entrypoint.sh"]
