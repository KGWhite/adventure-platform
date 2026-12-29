# System Architecture

## Overview

The Adventure Platform (`adventure-platform`) is an extensible adventure platform designed for interactive physical and digital quests. The initial domain theme is the **Adventurer Guild**:
- **Adventurer** (`USER`): Participants who accept quests, gain Guild Merit, and advance through ranks.
- **Guild Administrator** (`ADMIN`): Organizers who manage credentials, quests, ranks, promotions, and rewards.

## MVP Technology Stack

The platform is designed as a **Modular Monolith** prioritizing simplicity, developer productivity, and local reproducibility.

```text
┌────────────────────────────────────────────────────────┐
│                      Web Browser                       │
│        (Mobile / Desktop / PWA Standalone Mode)        │
│          /login  ──►  /user (USER) | /admin (ADMIN)    │
│                       /staff (STAFF)                   │
└───────────────────────────┬────────────────────────────┘
                            │ HTTPS (Port 443, TLS)
                            ▼
┌────────────────────────────────────────────────────────┐
│                  Nginx Reverse Proxy                   │
│               (infrastructure/nginx)                   │
│   ├── /api/  ──►  http://api:3000 (NestJS API)         │
│   ├── /ws    ──►  http://api:3000 (WebSocket Upgrade)  │
│   └── /      ──►  http://web:5173 (React PWA)          │
└──────────────┬─────────────────────────┬───────────────┘
               │                         │
               ▼                         ▼
┌────────────────────────────┐ ┌─────────────────────────┐
│         React Web          │ │       NestJS API        │
│        (apps/web)          │ │       (apps/api)        │
│  (Vite PWA, MUI, Theme)    │ │  ├── HealthModule       │
└────────────────────────────┘ │  ├── AuthModule         │
                               │  ├── AdminModule        │
                               │  ├── UsersModule        │
                               │  ├── AdventurersModule  │
                               │  ├── RanksModule        │
                               │  ├── CredentialsModule  │
                               │  ├── PromotionsModule   │
                               │  ├── QuestsModule       │
                               │  ├── BossesModule       │
                               │  ├── BattlesModule      │
                               │  ├── ActionCardsModule  │
                               │  ├── ProgressionModule  │
                               │  ├── InventoryModule    │
                               │  ├── ShopsModule        │
                               │  ├── EventsModule       │
                               │  └── PrismaModule       │
                               │  ┌───────────────────┐  │
                               │  │      Prisma       │  │
                               │  └─────────┬─────────┘  │
                               └────────────┼────────────┘
                                            │ SQL (PostgreSQL protocol)
                                            ▼
                               ┌─────────────────────────┐
                               │      PostgreSQL 16      │
                               └─────────────────────────┘
```

### Components

1. **Nginx Reverse Proxy (`infrastructure/nginx`)**
   - **Role**: Single HTTPS entry point and gateway for the integrated MVP stack.
   - **Ports**: Listens on port `443` (HTTPS / WSS, TLS enabled) and port `80` (HTTP, redirects to HTTPS).
   - **Certificates**: Local development self-signed certificate (`infrastructure/nginx/certs/server.crt` and `server.key`), generated via `infrastructure/nginx/generate-cert.sh`.
   - **Routing**:
     - `/api/` ──► `http://api:3000` (preserves full API path, e.g. `/api/v1/health`)
     - `/ws` ──► `http://api:3000` (WebSocket Upgrade gateway)
     - `/` ──► `http://web:5173` (React PWA, Web App Manifest, Service Worker, static assets)
   - **Upstream Resolution**: Upstreams are referenced through variables with `resolver 127.0.0.11 valid=10s` (Docker embedded DNS), so `api` / `web` service names are re-resolved at request time and recreated containers are reached without restarting Nginx.
   - **PWA Secure Context**: Provides HTTPS origin required for PWA Service Worker registration and Web App Manifest caching when testing from mobile and local network devices.

2. **Web (`apps/web`)**
   - **Framework**: React 19, TypeScript, Vite, MUI (@mui/material, @mui/icons-material, @emotion/react, @emotion/styled)
   - **UI Component System**: MUI is the single component framework. No competing component libraries are permitted.
   - **Theme Foundation**: Central MUI theme (`src/theme/`) configuring palette, typography, shape, spacing, and breakpoints (`xs`, `sm`, `md`, `lg`, `xl`), with extensibility for future story themes (`createAppTheme`).
   - **Root Providers**: Application wrapped in `ThemeProvider` and `CssBaseline`.
   - **Shared Layout Primitives**: `src/components/common/` (`PageContainer`, `PageHeader`, `LoadingState`, `EmptyState`, `ErrorState`).
   - **Adventurer Components**: `src/components/adventurer/` (`RankBadge` for data-driven rank presentation, `AdventurerPage` as the frame of the pages under `/user`, `CredentialList` for adventurer cards).
   - **Pixel RPG Style**: `src/components/pixel/` (pixel font, windows, canvas-drawn heroes and scenery), used by every Display Node, the `/status` terminal, the `/user` pages and the `UserLayout` navigation. `PixelScreen` is the frame of the big screens. Staff and admin tools keep the parchment theme.
   - **Admin Components**: `src/components/admin/` (`AdminDashboard` metrics, `AdminAdventurersView` table & modal, `AdminRanksView` DB configuration, `AdminCredentialsView` generic token management, `AdminStaffView` staff accounts and guild managers, `AdminQuestsView` quest definitions, `AdminMazesView` mazes and places, `AdminPromotionsView` promotion review, `AdminRewardsView` enemy strength and rewards).
   - **Layout Shells**: `src/layouts/` (`UserLayout` featuring mobile-first AppBar + BottomNavigation; `AdminLayout` featuring AppBar + persistent/collapsible Drawer sidebar sharing the same central theme).
   - **Routing & Protection**: Client-side history navigation with role-based route protection:
     - `/c/player/:value`, `/c/action/:value`: Public page explaining a card when a phone opens its link directly (iPhone background NFC reading, camera app). It loads no adventurer data.
     - `/login`: Public authentication page with quick demo account buttons.
     - `/user`: Mobile-first Adventurer Dashboard (Rank badge, Merit progress, Credential status, read-only equipment and backpack).
     - `/user/profile`: Adventurer detailed profile and credential management.
     - `/user/quests`: Read-only guild quest notices listing `GET /api/v1/quests` with gold / merit rewards; quests are accepted and claimed at `/guild`.
     - `/user/rewards`: Prizes that gold can be exchanged for, and the adventurer's own redemptions (read-only; redeeming happens on site).
     - `/admin`: Guild Administration Console (`dashboard`, `adventurers`, `ranks`, `credentials`, `staff`, `quests`, `mazes`, `promotions`, `rewards`).
     - `/guild`: **Guild Terminal (World Node)**: Adventurer Card scanning, Adventurer status, Quest acceptance, progress tracking, reward claiming, promotion submission and review, and equipping / unequipping items.
     - `/staff/maze`: **Maze Place**: The phone stays at one place in a maze; scanning a card means arriving, then the story, small chest or battle there. Needs no big screen and never changes the stage.
     - `/status`: **Adventurer Status Terminal**: Kid-facing kiosk; scanning an ID card shows level, progress to the next level, and learned / locked skill cards, with a LEVEL UP celebration for newly unlocked skills.
     - `/actor/boss`: **World Actor Terminal**: Mobile-first Boss battle control terminal with button attack or action card mode (continuous camera scanning, optional Web NFC, manual card buttons).
     - `/actor/shop/:shopId`: **Shop Keeper Terminal (World Actor)**: Card scanning, per-player offers with lock reasons, purchase confirmation with optional immediate equip.
     - `/display/shop-*`: **Shop Display Node** (e.g. `/display/shop-01`): Idle item showcase, welcome screen, purchase reveal animation, and equipment change toast.
     - `/display/:displayId`: **World Display Node** (e.g. `/display/boss-01`; every `/display/*` path other than `/display/shop-*` renders the Boss display): Large-screen RPG HUD with HP animations, sound/vibration effects, and victory settlement.
   - **Local Visual Feedback Architecture**:
     - `src/types/feedback.ts` (`FeedbackEvent`) and `src/components/feedback/` (`GameFeedbackOverlay`, `questCompletionToFeedbackEvent`). No page currently renders the overlay; it is kept as the extension point for local and real-time feedback.
     - **API Flow**: User action ──► API request ──► Backend validation & DB update ──► API success ──► Frontend `FeedbackEvent` ──► Staged animation sequence.
     - **Failure Handling**: On API failure or network fault, the success animation is strictly suppressed, and a standard error Alert UI is presented.
     - **Domain Separation**: Backend provides domain data only (`success`, `quest`, `questCompletion`, `meritGranted`) without UI/CSS coupling.
     - **Accessibility**: `@media (prefers-reduced-motion: reduce)` removes bouncy transforms and provides gentle fades. Clear semantic icons and text headings communicate success without relying solely on color.
     - **Future Event Extension Point**: The UI component only requires `FeedbackEvent`. Future real-time sources (WebSocket) can plug into this same pipeline without altering domain logic.
     - Cross-device real-time events are delivered by `ScreensModule` (WebSocket `/ws`) to `/display/*` views. *Not yet implemented*: Redis, MQTT, or any external event broker; events are broadcast within the single API process.
   - **PWA**: Integrated via `vite-plugin-pwa` with web manifest and service worker generation.
   - **Design**: Mobile-first responsive layout supporting mobile browsers, desktop displays, and PWA standalone installation.
   - **Scope**: Single unified frontend application.

3. **API (`apps/api`)**
   - **Framework**: NestJS (TypeScript, Modular Monolith)
   - **Global Prefix**: `/api/v1`
   - **Modules**:
     - `HealthModule`: Health monitoring (`GET /api/v1/health`)
     - `AuthModule`: Token-based authentication (`POST /auth/login`, `GET /auth/me`, `PUT /auth/password`, `POST /auth/logout`) with `JwtStrategy` and `RolesGuard`.
     - `AdminModule`: Protected administrative operations (`GET /admin/summary`), restricted to `ADMIN` role.
     - `UsersModule`: Identity management and password hashing (passwords never exposed). `POST /users` is restricted to `ADMIN` and always creates `USER` accounts (client-supplied `role` is rejected). `POST /users/staff` creates `STAFF` accounts and `GET /users/staff` lists them, both `ADMIN` only.
     - `AdventurersModule`: Adventurer profile management and rank assignment. `POST /adventurers` is restricted to `ADMIN`.
     - `RanksModule`: Database-driven rank tiers (F through S).
     - `CredentialsModule`: Token and tag identification abstraction (QRCODE, RFID, NFC); answers `503` while the database is unavailable. `POST /credentials` is restricted to `ADMIN`.
     - `BossesModule`: Boss definition and query (`GET /bosses`, `GET /bosses/:id`) and strength and reward settings (`PATCH /bosses/:id`, `ADMIN`).
     - World node write endpoints (battles, shops including `POST /shops/:shopId/preview`, guild scan, quest accept / claim / confirm / abandon, equipment, `PUT /stage`, `POST /stage/clear`) use `@StaffOnly()` (`JwtAuthGuard` + `RolesGuard`, `STAFF` or `ADMIN`); `GET /battles/active` too. `POST /status/scan`, other `GET` queries and the event stream stay public.
     - `BattlesModule`: Combat sessions (`POST /battles/scan`, `POST /battles`, `POST /battles/exam`, `POST /battles/training`, `POST /battles/maze`, `POST /battles/:id/attack`, `POST /battles/:id/cards`, `POST /battles/:id/abandon`, `GET /battles/active`, `GET /battles/:id`); snapshots equipment stats from `InventoryModule` at battle start. Action card combos (`battles/skills.ts`), the 6s combo timer and the 2s per-card cooldown live in API memory; actions on one battle are serialized. Every turn is saved before its events are sent, and the final blow in one transaction with everything it pays, so battles survive a restart and a failed save changes nothing. Actions carry a `requestId`; the phone resends an unanswered one unchanged and it counts once.
     - `ActionCardsModule`: Shared venue action cards (`GET /action-cards`) and card value resolution for battles. Requires the database.
     - `ProgressionModule`: Merit-based levels and skill unlocks (`apps/api/src/progression/levels.ts`), level sync after merit gains (used by battles and quests), the `/status` kiosk scan (`POST /status/scan`, requires the database), and the public level guide (`GET /status/levels`: merit thresholds and skill unlock levels) shown on idle status and boss screens.
     - `TrainingModule`: Training rules (`GET /training/settings` public, `PUT` `ADMIN`) and the number of runs that still pay today; the run itself is a `BattlesModule` battle.
     - `ChestsModule`: Chests from boss victories and quest rewards (`POST /chests/:id/open`), their secret skills, and the chances (`GET` / `PUT /admin/chest-settings`, `ADMIN`). `BattlesModule` and `QuestsModule` add chests in their own transactions.
     - `MazesModule`: Mazes, their places and each adventurer's progress (`GET /mazes`, `POST /mazes/places/:id/arrive`, `POST /mazes/visits/:id/open-chest`, `/surprise` and `/another-task`, `STAFF`; `POST /mazes/:id/enter`, `GET /mazes/walk`, `POST /mazes/walk/move` and `/leave` for a maze walked on the big screen; `/admin/mazes`, `ADMIN`). `BattlesModule` finishes a place in the transaction of the victory.
     - `PromotionsModule`: Rank promotions (`POST /promotions`, `POST /promotions/:id/approve`, `POST /promotions/:id/reject`, `GET /promotions`, `GET /promotions/mine`). Any staff may submit once the promotion exam (a `BattlesModule` battle) is passed or waived by a guild manager; the service limits reviews to `ADMIN` and `STAFF` with `isGuildManager`. Approval updates the request and the rank in one transaction. The guild scan uses it for the promotion status and to play ceremonies approved from the back office.
     - `QuestsModule`: Quest management (admin: `GET /admin/quests`, `POST /quests`, `PUT /quests/:id`; `GET /quests`, `GET /quests/:id`, `POST /player-quests`, `GET /player-quests/player/:id`, `POST /player-quests/:id/claim`, `POST /player-quests/:id/confirm`, `POST /player-quests/:id/abandon`, `POST /guild/scan`). Claiming requires the database: a conditional status update, the payout and the ledger entry share one transaction.
     - `InventoryModule`: Adventurer inventory and equipment (`GET /players/:playerId/inventory`, `POST /players/:playerId/equipment`, `DELETE /players/:playerId/equipment/:slot`).
     - `ShopsModule`: Shop catalog, scan and purchase transactions (`GET /shops/:shopId`, `POST /shops/:shopId/scan`, `POST /shops/:shopId/purchases`) and catalog management (admin: `/admin/shops/:shopId/items`). Requires the database (no in-memory fallback).
     - `LeaderboardModule`: Public top ten by accumulated merit (`GET /leaderboard`). Equal merit shares a place, adventurers without merit are left out, and the response holds only what the big screen shows (no IDs, usernames or card values). Requires the database.
     - `PrizesModule`: Prize redemption with gold (`GET /prizes`, `POST /prizes/scan`, `POST /prizes/preview`, `POST /prizes/redemptions`, `GET /prizes/redemptions/mine`) and management (admin: `/admin/prizes`, `/admin/prize-redemptions`). Redeeming and cancelling lock the adventurer, then the prize, so gold, stock and the per-person limit stay consistent. Requires the database.
     - `GoldModule`: `GoldService.change` is the only code that changes an adventurer's gold; it writes the `GoldLedger` entry in the caller's transaction and is used by battles, quests, shops and prizes. Admins read the history, adjust gold and audit balances (`/admin/adventurers/:id/gold`, `/admin/gold-audit`). Requires the database.
     - `StageModule`: The station the single staff phone is operating (`GET /stage` public, `PUT /stage` `STAFF` / `ADMIN`), saved in the `stage` table, so it survives an API restart. Switching broadcasts `stage.changed` to every display so the follow-mode `/display` switches with the phone; `POST /stage/clear` sends one station's big screen back to idle (`station.cleared`) when the staff member moves on to the next adventurer. Station IDs are defined in `stage/stations.ts` and mirrored in `apps/web/src/types/stage.ts`.
     - `ScreensModule`: The one realtime channel, a WebSocket gateway on `@nestjs/platform-ws` (`/ws?displayId=<station>`, status at `GET /events/status`). Every connection starts with `screen.snapshot` (current station, the battle running at the subscribed station and, at `maze-01`, the adventurer on the map); events emitted meanwhile follow it. A heartbeat goes out every 10 seconds; a screen that hears nothing for 25 seconds reconnects, and the gateway drops connections that stop answering pings for as long. If the snapshot cannot be read, the connection is closed and the screen tries again.
     - `EventsModule`: Global `EventsService` through which every module emits game events (`player.scanned`, `battle.*`, `reward.*`, `quest.*`, `shop.purchase_completed`, `equipment.changed`, `card.scanned`, `skill.cast`, `skill.fizzled`, `adventurer.level_up`, `stage.changed`, `status.viewed`, `shop.scanned`, `shop.item_previewed`, `guild.scanned`, `station.cleared`, `maze.walked`, `maze.updated`).
     - `PrismaModule`: Global Prisma database connection service. Drops dead pooled connections at once when PostgreSQL goes away, so requests work again soon after it is back.
   - **Request Validation**: Global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`); request body DTOs declare `class-validator` rules and invalid or unknown fields return `400 Bad Request`.
   - **ORM**: Prisma embedded directly within the API service.

4. **Database (`postgres`)**
   - **Engine**: PostgreSQL 16 (Alpine)
   - **Schema Management**: Managed via Prisma in `apps/api/prisma`.
   - **Containerization**: Managed as part of the Docker Compose stack.

5. **Package Management & Monorepo**
   - **Tool**: `pnpm` workspaces (`pnpm-workspace.yaml`).
   - **Lockfile**: `pnpm-lock.yaml`.

6. **Local Orchestration & Runtime**
   - **Tool**: Docker Compose (`compose.yaml`).
   - **Baseline Services**: `nginx`, `web`, `api`, `postgres`.

---

## Target Realtime & Display Architecture (Physical RPG Extension)

To support the physical RPG gameplay where real-world spaces represent the game environment, the architecture adopts a decoupled presentation, command, and identity input model:

```text
┌─────────────────────────────────┐
│     Physical Adventure Card     │ (Physical Card with Static QR Code Token)
└────────────────┬────────────────┘
                 │
                 ▼
┌─────────────────────────────────┐
│       Scanner Abstraction       │
│  ├── QRScanner (Camera / Web)   │ ◄─── Phase 1 MVP Core
│  ├── ManualScanner (Debug Mode) │ ◄─── Phase 1 Developer Fallback
│  └── NFCScanner (Future Reader) │ ◄─── Future Hardware Migration
└────────────────┬────────────────┘
                 │ Resolves credentialToken (adventureId)
                 ▼
┌─────────────────────────────────┐
│       Actor Device (Web)        │ (Mobile Browser: Guild Staff / Boss / Merchant)
└────────────────┬────────────────┘
                 │ Command (HTTP / REST API with credentialToken)
                 ▼
┌─────────────────────────────────┐
│     NestJS API / Game Server    │ (Resolves Credential -> Player, Rule Engine)
└────────────────┬────────────────┘
                 │ Realtime Event (WebSocket push)
                 ▼
┌─────────────────────────────────┐
│       Display Node (Web)        │ (TV / Monitor / Projector: /display/*)
└─────────────────────────────────┘
```

### Architectural Decisions (ADR Summary)
1. **Phase 1 Identity & Credential Decision (QR Code MVP)**:
   - Phase 1 MVP adopts physical **Adventure Cards featuring QR Codes**, scanned via built-in device cameras (mobile phones, laptops, tablets), paired with a **Manual Credential Input** debug mode.
   - NFC is deliberately bypassed in Phase 1 to eliminate peripheral reader procurement, tag protocol variances, and mobile browser permission hurdles (such as iOS Web NFC constraints), accelerating end-to-end game loop validation.
2. **Strict Decoupling of Adventure ID from Credential Carrier**:
   - The QR Code is **not** the Adventure ID; it is merely a static credential carrier.
   - The QR Code payload strictly holds a static credential token (as the link `https://<site>/c/player/{token}`) and **never** stores dynamic character state (HP, gold, merit, quests).
   - Core game engines (Battle, Shop, Guild, Quests, Display) depend solely on the resolved `Player` identity and are wholly oblivious to how the credential token was acquired.
3. **Scanner Abstraction & Migration Boundary**:
   - Target design: all input mechanisms implement a unified `Scanner` interface outputting a standard `AdventureIdentity` token.
   - *Current implementation*: `/actor/boss`, `/guild`, `/actor/shop/:shopId`, `/status` and the `/staff` stations each offer a camera / manual input mode and send the raw `credentialValue` to the API. All of them use the `useQrScanner` hook (with a continuous mode for action cards), which decodes with the browser's `BarcodeDetector` where available (Android Chrome) and falls back to jsQR on downscaled frames elsewhere (iPhone Safari, desktop browsers). Identity scanning on `/guild`, `/actor/shop`, `/actor/boss`, the status kiosk and every `/staff` station can also use `useNfcScanner` (Web NFC, Android Chrome only; it reads the first NDEF text or URL record, so cards must be written with the same link as the QR code), and the guild, shop and boss readers stop after one identity card; `/actor/boss` uses a second reader for action cards in battle. In `/staff`, a station that is not shown releases its camera and NFC reader. Payloads are classified by `utils/scanPayload.ts` (`/c/player/…` identity card links vs `/c/action/…` action card links; the older `adventure://` payloads still work). A link from another site is refused, which keeps development cards out of production; the card site is `CARD_BASE_URL` (baked into the web image) or, when empty, the site in use, and every decode plays local feedback (`utils/scanFeedback.ts`) before any API call. A shared `Scanner` interface has not been extracted yet.
   - **Future NFC Migration Impact Boundary**:
     - *Modules Affected*: Only the edge input adapter (`QRScanner` replaced or supplemented by `NFCScanner` / Web NFC / serial reader adapter).
     - *Modules Guaranteed Unaffected*: NestJS API, Prisma schema, `User`/`AdventurerProfile` domains, QuestsModule, Battle logic, Shop logic, Rule Engine, WebSocket Gateway, and Display Node views.
4. **Separation of Control and Presentation**:
   - **Actor Device = Control**: Staff/GM mobile web interface dedicated to scanning, selecting skills, and executing commands. In the first venue setup one staff phone plays every station from `/staff` (guild, shop, training, boss, status, leaderboard, prizes), reusing the per-node controls; stations already opened stay mounted so switching away keeps their state.
   - **Idle screens show the full picture**: adventurers may only see the big screen, so before any card is scanned each station shows what is on offer: the shop's whole catalog, the guild quest board, the boss's stats with the action card skill guide, and the level ladder on the status screen.
   - **Display Node = Presentation**: Dedicated web application views (`/display/guild-01`, `/display/shop-01`, `/display/training-01`, `/display/boss-01`, `/display/status-01`, `/display/leaderboard-01`, `/display/prize-01`, `/display/maze-01`) optimized for spectators and adventurers, strictly rendering animations and UI upon event reception. The follow-mode `/display` asks `GET /stage` on load and after every reconnect, switches on `stage.changed`, and keeps station screens it has shown mounted so they stay current.
5. **Command vs Event Transport Separation**:
   - **Commands (Mutations)**: Handled strictly via standard HTTP REST APIs (`POST /api/v1/battles`, `POST /api/v1/battles/:id/attack`, `POST /api/v1/battles/scan`, `POST /api/v1/credentials/validate`).
   - **Realtime Events (Presentations)**: Dispatched asynchronously via the WebSocket gateway to subscribed Display Nodes. Display nodes remain stateless renderers: a snapshot replaces whatever they showed, without sound or animation. Boss battles, exams and training come back this way; shop, guild, status and prize displays return to idle until the next scan.
   - **Implemented Event Schema**:
     - `player.scanned`: Adventurer card recognized, payload contains player name, level, hp, gold, merit.
     - `battle.started`: Combat initialized, displays player vs boss arena and health bars.
     - `battle.attack`: Attack motion initiated, triggers attack flash and sound.
     - `battle.damage`: Damage dealt and received, displays floating damage numbers, triggers screen shake, updates HP bars.
     - `battle.victory`: Boss defeated, displays victory aura and fanfare.
     - `battle.defeat`: Challenger fallen, displays defeat banner.
     - `training.completed`: The last training turn was played (total damage, best hit, whether it pays); `reward.received` follows when it does.
     - `reward.received`: Gold and Merit awarded, reflects server ledger update (the boss's configured gold and merit, Medal; or the training reward, without an item).
     - `chest.opened`: Staff opened a chest (player and contents: skill, item or gold); published to the display it was opened at.
     - `quest.accepted`, `quest.progress_updated`, `quest.completed`, `quest.reward_claimed`, `quest.abandoned`: Guild quest lifecycle events (currently published to `guild-01`).
     - `quests.changed`: An admin saved a quest; published to every display so the guild quest board reloads.
     - `shops.changed`: An admin saved a shop item; published to every node so the shop display and the shop station reload the catalog.
     - `leaderboard.changed`: An adventurer gained merit or was promoted; published to every node so the leaderboard reloads.
     - `prizes.changed`: An admin saved a prize, adjusted stock or cancelled a redemption; published to every node so the prize display and the prize station reload.
     - `prize.scanned` / `prize.previewed` / `prize.redeemed`: The prize station's scan result, the prize being confirmed and a completed redemption, published to its display (default `prize-01`).
     - `shop.purchase_completed`: Purchase succeeded (item, price, gold after, equipped flag); published to the shop's display (default `shop-01`). Failed purchases emit nothing.
     - `equipment.changed`: Slot change with new total attack / defense; published to the shop display on purchase-with-equip, or to `guild-01` when changed at the guild.
     - `card.scanned`: An action card was accepted for a battle (card type, cast slot, combo deadline); emitted before the turn resolves so the display can react immediately. Cooldown repeats emit nothing.
     - `skill.cast`, `skill.fizzled`: Combo outcome (skill, cards, damage / heal, whether the boss countered, `lockedSkill` when an unlearned combo fell back to element bolt); followed by the usual `battle.damage` and outcome events when HP changes.
     - `adventurer.level_up`: Merit gain raised the level (from / to, unlocked skills, source); published to the battle's display after `reward.received`, or to `guild-01` after a quest claim.
     - `adventurer.rank_up`: A promotion was approved at the counter, or its ceremony plays at the next guild scan (from / to rank, unlocked shop items, new promotion status); published to `guild-01`.
     - `screen.snapshot`: Sent by the gateway to one screen, first on every connection (`stage`, `battle` or `null`, `maze` or `null`).
     - `stage.changed`: The staff console switched station (`nodeId`, `previousNodeId`); broadcast with `displayId: 'all'`.
     - `status.viewed`: A status scan result (same body as `POST /status/scan`), published to the scan's `displayId` (default `status-01`) for the status big screen.
     - `shop.scanned`, `guild.scanned`: The shop / guild scan result (same body as the scan endpoint: offers with lock reasons, or quests and inventory) so the big screen mirrors the staff phone for adventurers who only watch the screen.
     - `shop.item_previewed`: The item the shopkeeper is confirming (`itemId`, or `null` when closed).
     - `station.cleared`: The staff member moved on to the next adventurer; the station's big screen returns to idle.
     - `maze.walked` / `maze.updated`: The map with everything on it (`walk`, or `null` after leaving), sent to `maze-01`. `maze.walked` brings the map back to the screen; `maze.updated` only refreshes it after a battle, chest or surprise.

6. **Generalization to World Output Node (Long-Term)**:
   - Output channels will generalize from screens (`Display`) to sensory and physical actuations (`Audio`, `Light`, `Physical Effects`), triggered by unified domain events.

---

## Current Status & Next Steps

- **Completed**: Boss Vertical Slice MVP (`/actor/boss` + `/display/boss-01` + BattlesModule + EventsModule + BossesModule)
- **Completed**: Guild + Quest Vertical Slice MVP (`/guild` + `PlayerQuest` acceptance, progress and reward claim)
- **Completed**: Shop + Equipment Vertical Slice MVP (`/actor/shop/shop-01` + `/display/shop-01` + ShopsModule + InventoryModule; see [Shop + Equipment spec](../specs/shop-equipment.md))
- **Completed**: Action Card Battle Vertical Slice MVP (instant scan feedback, `/actor/boss` card mode, ActionCardsModule, card slot and skill effects on `/display/boss-01`; see [Action Card Battle spec](../specs/action-card-battle.md))
- **Completed**: Adventurer Progression Vertical Slice MVP (merit-based levels, skill unlocks and battle locks, `/status` kiosk, ProgressionModule; see [Adventurer Progression spec](../specs/adventurer-progression.md))
- **Completed**: Staff Console Vertical Slice MVP (`STAFF` role, `/staff` console, follow-mode `/display`, `/display/guild-01` and `/display/status-01`, StageModule, staff-only world node endpoints; see [Staff Console spec](../specs/staff-console.md))
- **Completed**: Rank Up (merit threshold, staff submission, guild manager review, guild screen ceremony)
- **Completed**: Quest and reward administration (`/admin/quests`, `/admin/rewards`)
- **Completed**: Shop administration (`/admin/shop`)
- **Completed**: Leaderboard big screen (`/display/leaderboard-01`, leaderboard station in `/staff`)
- **Completed**: Prize redemption (`prize-01` station and display, `/admin/prizes`, `/user/rewards`)
- **Completed**: Production hardening (private `JWT_SECRET` required, login attempt limit, admin-only account lookup)
- **Completed**: Training at a dummy (`training-01` station and display, rules at `/admin/rewards`)
- **Completed**: Promotion boss battle (promotion exam at the boss station, difficulty at `/admin/ranks`)
- **Completed**: Gold ledger (history, manual adjustment and audit at `/admin/adventurers`)
- **Completed**: Saved battles and request IDs (resume or abandon after a restart, automatic resend on the staff phone)
- **Completed**: Chests with secret skills, gear or gold (boss victories and quest rewards, chances at `/admin/rewards`)
- **Completed**: Mazes with on-site places (`/staff/maze`, `/admin/mazes`)
- **Completed**: Mazes walked on the big screen (`maze-01` station and display)
- **Completed**: Surprises in mazes (three boxes, hero actions, blessings)
- **Next Candidates**: More maze surprises (rock paper scissors, element riddles), real-device tests and the production domain

See [Game Design Document](../game-design.md) for full scenario descriptions and the Phase 1 Boss Battle POC specification.
See [Domain Model](domain-model.md) for details on entity relationships, authentication, credential abstractions, and rank design.
