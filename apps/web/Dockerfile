FROM node:22-alpine

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@12.8.1 --activate

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
COPY packages/ ./packages/

RUN pnpm install --frozen-lockfile

COPY apps/web ./apps/web

WORKDIR /app/apps/web

# Baked into the bundle: shows the demo account buttons on /login and
# the test card buttons at the stations
ARG VITE_DEMO_LOGIN=false
ENV VITE_DEMO_LOGIN=$VITE_DEMO_LOGIN

# Baked into the bundle: site written on the cards; empty = the site in use
ARG VITE_CARD_BASE_URL=
ENV VITE_CARD_BASE_URL=$VITE_CARD_BASE_URL

RUN pnpm build

EXPOSE 5173

CMD ["pnpm", "preview"]
