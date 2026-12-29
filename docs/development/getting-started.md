# Getting Started

This guide describes how to run and develop the Adventure Platform locally.

## Prerequisites

- **Docker** & **Docker Compose** (v2+)
- **Node.js**: v22+ LTS (tested with Node v22 and v24 LTS; aligned with Docker images and root `package.json` engines)
- **pnpm**: v12.8.1 (pinned in root `package.json` `packageManager` and Dockerfiles)
- **PostgreSQL**: 16 (pinned via `postgres:16-alpine` in `compose.yaml`)

> For full version selection and dependency management guidelines, see [Dependency and Version Policy](dependency-policy.md).

## Quickstart (Integrated Docker Compose Stack)

The fastest and primary way to run the entire integrated stack is Docker Compose with Nginx acting as the single HTTPS entry point.

### 1. Setup Environment Variables
```bash
cp .env.example .env
```
The example enables `SEED_DEMO_DATA`, which creates the demo accounts below. In production set it to `false`, set `ADMIN_PASSWORD` (creates the first administrator when none exists), set `CARD_BASE_URL` to the production site, and replace `JWT_SECRET` (at least 32 characters; otherwise the API refuses to start) and `POSTGRES_PASSWORD`; see the table in [README.md](../../README.md#1-環境變數設定).

### 2. Generate Development TLS Certificate
Generate a local self-signed certificate for HTTPS before launching the stack:
```bash
# For localhost testing:
./infrastructure/nginx/generate-cert.sh

# Or for local network (LAN) testing from mobile devices:
./infrastructure/nginx/generate-cert.sh 192.168.1.100
```
> Alternatively, you can run the underlying OpenSSL command directly:
> ```bash
> openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
>   -keyout infrastructure/nginx/certs/server.key \
>   -out infrastructure/nginx/certs/server.crt \
>   -subj "/CN=localhost" \
>   -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
> ```

### 3. Start the Complete Stack
```bash
docker compose up --build
```

When starting, Docker Compose will launch four services:
1. `postgres`: PostgreSQL 16 database with health check.
2. `api`: NestJS modular monolith (automatically executes Prisma migrations and seeds game data, plus demo accounts when `SEED_DEMO_DATA=true`).
3. `web`: React Vite PWA frontend build served internally.
4. `nginx`: Reverse proxy gateway terminating TLS and routing requests (ports 80 and 443):
   - `https://<host>/` ──► `http://web:5173`
   - `https://<host>/api/` ──► `http://api:3000`
   - `wss://<host>/ws` ──► `http://api:3000`
   - `http://<host>/` (port 80) ──► redirects to HTTPS (port 443)

### 4. Port Requirements & Network Architecture

| Port | Protocol | Service | Scope | Description |
| :--- | :--- | :--- | :--- | :--- |
| **80** | TCP (HTTP) | `nginx` | Inbound / Public | HTTP entry point; automatically redirects 301 to HTTPS (Port 443) |
| **443** | TCP (HTTPS / WSS) | `nginx` | Inbound / Public | Main secure entry point for frontend, API (`/api`), and WebSockets (`/ws`) |

> **Container-internal ports (no host port publication)**:
> - `5432` (`postgres` container): Accessible only within the Docker network by `api`. Database access for dev/ops tools can be performed via `docker exec -it adventure-postgres psql -U adventure_user -d adventure_platform` or one-off containers.
> - `3000` (`api` container): Proxied internally by Nginx (`http://api:3000`).
> - `5173` (`web` container): Proxied internally by Nginx (`http://web:5173`).

#### Docker Network Architecture & Static IP Allocation

- **Network Name**: `adventure-platform_default`
- **Driver / Subnet**: Bridge / `172.18.0.0/16`
- **Nginx Static IP**: `172.18.0.10` (fixed in `compose.yaml` to ensure port forwarding persistence across container recreations)
- **Web / API / Postgres**: Dynamically allocated by Docker Engine within `172.18.0.0/16`. Services continue to communicate using Docker internal DNS service names (`web`, `api`, `postgres`).
- **Nginx Upstream Resolution**: `nginx.conf` resolves `api` / `web` per request through `resolver 127.0.0.11` (Docker embedded DNS), so rebuilding or recreating `api` or `web` does not require restarting Nginx even if their IPs change.

```text
Host Network (Debian 13)
└── Docker Network: adventure-platform_default (Subnet: 172.18.0.0/16)
    ├── nginx    ──► Static IP: 172.18.0.10 (Host published ports: 80, 443)
    ├── web      ──► Dynamic IP (Internal: 5173)
    ├── api      ──► Dynamic IP (Internal: 3000)
    └── postgres ──► Dynamic IP (Internal: 5432)
```

#### Host Firewall (firewalld) & StrictForwardPorts Considerations

Host firewall rules must be managed by the host administrator and are not modified by Docker or automation scripts:
- When using firewalld with `StrictForwardPorts=yes`, port forwarding rules pointing to Nginx should target `172.18.0.10:80` and `172.18.0.10:443`.
- To allow inter-container and outbound communication on the Docker bridge, the administrator can trust the subnet:
  ```bash
  sudo firewall-cmd --permanent --zone=trusted --add-source=172.18.0.0/16
  sudo firewall-cmd --reload
  ```
- To verify Nginx IP after container recreations:
  ```bash
  docker inspect adventure-nginx --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}'
  ```

### 5. Verify Running Services via HTTPS
- Web application (PWA): [https://localhost](https://localhost) (redirects to `/login`)
- Health check: [https://localhost/api/v1/health](https://localhost/api/v1/health) (returns `{"status":"ok"}`)

> **Note on Browser Certificate Warning**: Because the certificate is self-signed for local development, browsers will display a security warning. Click **Advanced** ──► **Proceed to localhost (unsafe)** to open the application.

## Mobile Device & Local Network Testing
To test the PWA from a mobile device or other computer on the same Wi-Fi/LAN:
1. Determine your computer's local IP address (e.g. `192.168.1.100`).
2. Generate the certificate including your LAN IP:
   ```bash
   ./infrastructure/nginx/generate-cert.sh 192.168.1.100
   ```
3. Restart or start the stack:
   ```bash
   docker compose up -d
   ```
4. On your mobile browser, open `https://192.168.1.100`.
   Cards are only accepted on the site written on them, so cards copied from `https://192.168.1.100` stop working when the IP address changes. To keep test cards usable, set `CARD_BASE_URL` to a fixed development name such as `https://dev.example.com`.
5. Accept the browser's certificate warning to enter the secure context.
6. Verify that the **Web App Manifest** loads and the **Service Worker** registers without mixed-content errors.

## Local Source-Level Development

For active feature coding without container rebuilds:

### 1. Install Dependencies
```bash
pnpm install
```

### 2. Start PostgreSQL via Docker Compose
```bash
docker compose up -d postgres
```

### 3. Database Migrations and Seed
```bash
# Generate Prisma Client
pnpm prisma:generate

# Apply migrations
pnpm --filter @adventure-platform/api db:migrate

# Seed ranks, game data and development accounts
SEED_DEMO_DATA=true pnpm --filter @adventure-platform/api db:seed
```

#### Development Seed Accounts & Skeleton Data (strictly for dev testing):
Accounts, profiles, credentials and example prizes need `SEED_DEMO_DATA=true` and are only created when missing, so reseeding or restarting never resets passwords, progress or stock. Recreate the database to restore them.
- **Admin**: `username: admin`, `password: admin123` (Role: `ADMIN`)
- **Staff**: `username: staff`, `password: staff123` (Role: `STAFF`, guild manager) — opens the `/staff` console; also needed for `/guild` and `/actor/*`
- **Adventurer User**: `username: adventurer`, `password: adventurer123` (Role: `USER`)
- **Adventurer Profile**: `displayName: Rookie Adventurer`, `rank: Rank F`
- **Demo Adventurers**: `username: aria` and `username: leon`, both with `password: adventurer123` (Role: `USER`)
- **Sample Credentials**: `ADV-DEV-001-QR` (QRCODE) and `ADV-DEV-001-NFC` (NFC) for Rookie Adventurer; `cred-demo-001` (Aria) and `cred-demo-002` (Leon), both QRCODE
- **World Boss**: `boss-01` Black Knight (HP 150, 30 gold / 5 merit)
- **Maze Enemies**: `slime` 史萊姆 (HP 60) and `dungeon-king` 地城之王 (HP 220)
- **Demo Maze**: `maze-demo` 王城遠征, four places for `/staff/maze`; `maze-demo-screen` 史萊姆地下城, walked on the big screen (`maze-01`)
- **Quests**: `公會新手報到` (`quest-starter-001`, confirmed by staff, once per adventurer, 30 gold / 50 merit) and `討伐黑騎士` (`quest-defeat-black-knight`, target `boss-01`, five times per adventurer, 100 gold / 30 merit)
- **Reward Skeleton**: `Guild Welcome Badge` (type: `virtual_item`)

### 4. Run Development Servers
You can run services individually using pnpm workspace filtering:

- **Start API service in watch mode**:
  ```bash
  SEED_DEMO_DATA=true pnpm dev:api
  # or
  SEED_DEMO_DATA=true pnpm --filter @adventure-platform/api start:dev
  ```
  > `SEED_DEMO_DATA=true` lets the API start with the public example `JWT_SECRET`. Without it, set your own `JWT_SECRET` of at least 32 characters.

- **Start Web service in watch mode**:
  ```bash
  pnpm dev:web
  # or
  pnpm --filter @adventure-platform/web dev
  ```

### 5. Running Tests
- **API Tests**:
  ```bash
  pnpm test
  # or
  pnpm --filter @adventure-platform/api test
  ```
- **API Integration Tests** (Shop + Equipment, Action Card Battle, Adventurer Progression, Staff Console, Quest Claim, Staff Accounts, Boss Reward, Rank Up, Quest Admin, Adventurer Registration, Lost Cards, Shop Admin, Leaderboard, Prizes, Production Hardening, Promotion Exam, Gold Ledger, Battle Recovery, Screens, Mazes; requires a migrated database seeded with `SEED_DEMO_DATA=true`, including the `staff` account the suites log in with):
  ```bash
  DATABASE_URL=postgresql://adventure_user:adventure_password@localhost:5432/adventure_platform_test \
    pnpm --filter @adventure-platform/api test:e2e
  ```
  > The suites reset the demo adventurer Aria (`cred-demo-001`): gold, rank, merit, level, quests, promotion requests, exam passes, inventory and purchases. They run one file at a time because they share the database. The Staff Console suite also scans Leon (`cred-demo-002`) on `/status`, which marks his level as seen. Point `DATABASE_URL` at a dedicated test database, never at data you want to keep.

### 6. Building Packages
- **Build all packages**:
  ```bash
  pnpm build
  ```
- **Build individual packages**:
  ```bash
  pnpm --filter @adventure-platform/api build
  pnpm --filter @adventure-platform/web build
  ```

### 7. Exploring Authentication & Protected API Endpoints
When developing directly at the source level (`pnpm dev:api`), endpoints are reachable directly on `http://localhost:3000`:
```bash
# 1. Login as Adventurer (USER)
USER_TOKEN=$(curl -s -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"adventurer","password":"adventurer123"}' | grep -o '"accessToken":"[^"]*' | cut -d'"' -f4)

# 2. Get Current Adventurer Profile
curl http://localhost:3000/api/v1/auth/me -H "Authorization: Bearer $USER_TOKEN"

# 3. Verify USER cannot access Admin Protected API (Returns 403 Forbidden)
curl -i http://localhost:3000/api/v1/admin/summary -H "Authorization: Bearer $USER_TOKEN"

# 4. Login as Administrator (ADMIN)
ADMIN_TOKEN=$(curl -s -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"admin123"}' | grep -o '"accessToken":"[^"]*' | cut -d'"' -f4)

# 5. Access Admin Protected API as ADMIN (Returns 200 OK with metrics)
curl http://localhost:3000/api/v1/admin/summary -H "Authorization: Bearer $ADMIN_TOKEN"
```

> In the integrated Docker Compose environment, replace `http://localhost:3000` with `https://localhost` (add `-k` for self-signed certificate, e.g. `curl -k https://localhost/api/v1/auth/me -H "Authorization: Bearer $USER_TOKEN"`).
