FROM node:18-alpine AS builder

WORKDIR /app

RUN apk add --no-cache python3 make g++

COPY package*.json ./
COPY tsconfig*.json ./
COPY nest-cli.json ./

RUN npm ci

COPY src ./src
RUN npm run build

RUN npm prune --production

FROM node:18-alpine

RUN apk add --no-cache \
    nmap \
    nmap-scripts \
    iputils \
    bind-tools \
    curl \
    && rm -rf /var/cache/apk/*

WORKDIR /app

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY package*.json ./

RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001 && \
    chown -R nodejs:nodejs /app

RUN chmod +s /usr/bin/nmap

USER nodejs

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD curl -f http://localhost:3000/reports/stats || exit 1

CMD ["node", "dist/main"]
