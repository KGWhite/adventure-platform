# Domain Model & Identity Architecture

This document defines the core domain model established in Phase 2 and extended in Phase 3 with authentication, role authorization, and role-based frontend layouts.

## 1. Domain Overview

The system models an **Adventurer Guild**:
- **USER** (`Role.USER`): An adventurer who registers credentials, accepts quests, and progresses through guild ranks.
- **STAFF** (`Role.STAFF`): On-site staff who operate world node stations (guild counter, shop, training, boss, status, leaderboard, prizes) from the `/staff` console. No adventurer profile.
- **ADMIN** (`Role.ADMIN`): A guild administrator who creates and manages quests, approves promotions, and configures guild ranks and rewards. Can also use the staff console.

```text
┌──────────────┐          1:1          ┌───────────────────┐
│     User     ├───────────────────────┤ AdventurerProfile │
└──────┬───────┘                       └───────┬─────┬─────┘
       │                                       │     │
       │ (reviews / approves)             N:1  │     │ 1:N
       ├─────────────────┐                     │     ├───► Credential
       │                 │                     │     ├───► QuestCompletion ◄─── Quest
       ▼                 ▼                     ▼     ├───► MeritLedger
┌──────────────┐  ┌──────────────┐     ┌──────────────┐  └───► PromotionRequest
│QuestApproval │  │PromotionRev. │     │     Rank     │
└──────────────┘  └──────────────┘     └──────────────┘
                                         ▲          ▲
                                         │(from/to) │(requiredRank)
                                         │          │
                              PromotionRequest     Quest

┌──────────────────┐
│      Reward      │ (Extensible skeleton: virtual_item, physical_reward, device_action, etc.)
└──────────────────┘
```

> The diagram shows the Phase 4 identity and progression entities. `PlayerQuest` (AdventurerProfile ↔ Quest progress), `Boss`, `Battle` (AdventurerProfile ↔ Boss), and the Shop + Equipment entities (`Item`, `Shop`, `ShopItem`, `PlayerItem`, `Purchase`) and prize redemption (`Prize`, `PrizeRedemption`) are described in [Core Entities](#2-core-entities).

### Intended MVP Gameplay & Progression Loop
The end-to-end progression loop designed for the MVP is:
```text
Adventurer (User)
  └─► Credential (QR / RFID / NFC token identification)
        └─► Quest (Rank-qualified adventure task)
              └─► Quest Completion (Submission for verification)
                    └─► Guild Merit (Ledger event recorded in MeritLedger)
                          └─► Promotion Eligibility (Merit threshold met)
                                └─► Promotion Request (Adventurer or system submits request)
                                      └─► Admin Review (Guild Administrator evaluates)
                                            └─► Rank Up (Upgraded to next Rank)
```
> [!NOTE]
> Phase 4 established the **database and domain skeleton** for this loop. The Boss and Guild + Quest vertical slices then implemented quest acceptance, automatic progress on boss defeat, and reward claiming via `PlayerQuest` (merit is written to `MeritLedger` on claim). Rank Up added promotion requests, review and the `requiredRankId` check when accepting a quest. Physical prizes are redeemed with gold through `Prize` and `PrizeRedemption`; the extensible `Reward` catalog is still not used.

---

## 2. Core Entities

### User (`users` table)
Represents identity, credentials, and access control.
- `id`: Unique identifier (CUID)
- `username`: Unique login handle
- `passwordHash`: Bcrypt-hashed password (never stored in plain text and never exposed through API responses)
- `role`: Enum `USER`, `STAFF` or `ADMIN`
- `isGuildManager`: Lets a `STAFF` account review promotions (default: `false`; ignored for other roles, `ADMIN` can always review)
- `tokenVersion`: Increments when the password is reset or changed, which invalidates the access tokens issued before (default: `0`)
- `createdAt`, `updatedAt`: Audit timestamps

### Rank (`ranks` table)
Represents adventurer rank progression.
- `id`: Unique identifier (CUID)
- `code`: Rank code (`F`, `E`, `D`, `C`, `B`, `A`, `S`)
- `name`: Display name (e.g., "Rank F", "Rank S")
- `order`: Numeric sort order (1 for F, 7 for S)
- `promotionThreshold`: Merit threshold required for promotion eligibility
- `examRequired`, `examHp`, `examTurnLimit`: Promotion exam to win before applying for this rank (default: required, 8 turns); edited at `/admin/ranks` and never reset by the seed
- **Design Principle**: Rank behavior and progression rules are strictly **database-driven** rather than hard-coded in application logic. This ensures future game templates can configure custom rank tiers without code modifications.

### AdventurerProfile (`adventurer_profiles` table)
Represents the guild adventurer persona linked to a user account.
- `id`: Unique identifier (CUID)
- `userId`: Foreign key to `User` (1-to-1 relationship, cascade delete)
- `displayName`: Character / adventurer name
- `currentRankId`: Foreign key to `Rank` (initial default is Rank F)
- `level`: Adventurer level, a cache derived from accumulated `merit` (Lv1 0 / Lv2 20 / Lv3 50 / Lv4 100 / Lv5 160). Recomputed in the same transaction whenever merit increases (battle victory, quest claim); never decreases.
- `lastSeenLevel`: Level the adventurer last saw at `/status` (default: `1`); skills unlocked above it are shown as NEW once
- `hp`: Current health points (default: `100`)
- `maxHp`: Maximum health points (default: `100`)
- `gold`: Circulating coins currency (default: `0`, never below `0` by a database check). Changed only by `GoldService`, in the same transaction as each GoldLedger entry
- `merit`: Cached guild merit balance (default: `0`, incremented in the same transaction as each MeritLedger entry)
- `createdAt`, `updatedAt`: Timestamps

### Credential (`credentials` table)
Represents physical or digital identification tokens assigned to adventurers.
- `id`: Unique identifier (CUID)
- `adventurerId`: Foreign key to `AdventurerProfile` (1-to-many relationship, cascade delete)
- `type`: Enum `CredentialType` (`QRCODE`, `RFID`, `NFC`)
- `value`: Unique token identifier / tag serial / QR payload
- `enabled`: Boolean flag indicating if token is active
- **Hardware Abstraction & Multi-Credential Design**: Core domain abstractions are decoupled from physical hardware scanning devices.
  - *Phase 1 Focus*: Leverages `CredentialType.QRCODE` as the static carrier printed on physical Adventure Cards, resolved by Camera-based Scanners.
  - *1:N Player-to-Credential Mapping*: Supports token rotation, revocation of lost cards, and multi-credential binding without mutating the underlying adventurer profile.
  - *Future NFC Upgrade*: An adventurer starting with a QR card can subsequently register an `NFC` token under the same profile, allowing both credentials to resolve to the same character without profile migration.
  - *Stateless Token Rule*: `value` stores only a static token (the last part of the card link `https://<site>/c/player/{token}`); dynamic state (HP, gold, merit) is strictly persisted in server domain tables.

### Quest (`quests` table)
Represents a task or mission available to adventurers in the game world.
- `id`: Unique identifier (CUID)
- `title`: Short task title (API responses also expose it as `name`)
- `description`: Quest instructions or objectives
- `objectiveType`: `defeat_boss` (the server counts victories) or `staff_confirm` (a staff member checks the goal at the guild counter)
- `targetId`: Boss to defeat (e.g., `boss-01` / `black-knight`); `null` for `staff_confirm`
- `targetCount`: Required completion count (default: `1`)
- `staffNote`: How staff check a `staff_confirm` quest, such as the right password. Returned only by the staff-only guild scan and accept endpoints and the admin list; never by public endpoints or events
- `perPersonLimit`: Times one adventurer may finish the quest (claimed quests count, abandoned ones do not); `null` means no limit. Accepting beyond it returns `409 QUEST_LIMIT_REACHED`
- `rewardGold`: Gold granted upon claiming quest reward (default: `0`)
- `rewardMerit`: Merit points granted upon claiming quest reward (default: `0`)
- `rewardChest`: Whether claiming also gives a chest (default: `false`)
- `meritReward`: Legacy Phase 4 merit field kept for compatibility; read only as a fallback when `rewardMerit` is missing
- `requiredRankId`: Optional foreign key to `Rank`; accepting the quest below this rank returns `409 RANK_REQUIRED` (compared by `Rank.order`)
- `enabled`: Whether the quest can be accepted; adventurers who already hold a disabled quest can still finish and claim it
- `createdAt`, `updatedAt`: Timestamps
- **Editing**: Admins create and edit quests at `/admin/quests`. Accepted quests keep their own `targetCount`; the reward is the one set when it is claimed. Quests are disabled rather than deleted, because deleting one would delete its `PlayerQuest` history.
- **Design Principle**: Scope is deliberately minimal. Does not use a complex scripting engine or DSL; objectives are purely declarative.

### PlayerQuest (`player_quests` table)
Represents an individual adventurer's active or historical quest progression instance.
- `id`: Unique instance identifier (CUID)
- `playerId`: Foreign key to `AdventurerProfile` (cascade delete)
- `questId`: Foreign key to `Quest` (cascade delete)
- `progress`: Current accumulated count towards target (default: `0`)
- `targetCount`: Target requirement snapshot (default: `1`)
- `status`: Enum `PlayerQuestStatus` (`ACCEPTED`, `COMPLETED`, `CLAIMED`, `ABANDONED`)
- `acceptedAt`: Timestamp when quest was accepted at Guild Terminal
- `completedAt`: Timestamp when objective condition was satisfied
- `claimedAt`: Timestamp when reward was claimed
- `confirmedBy`: Staff member who confirmed a `staff_confirm` quest (set to null if the account is deleted)
- **State Semantics**:
  - `accepted`: Quest is active and in progress.
  - `completed`: Quest objective is achieved; waiting for player to return to Guild and claim reward.
  - `claimed`: Reward has been paid out; prevents double completion and double claiming. Confirming a `staff_confirm` quest goes from `accepted` straight to `claimed`.
  - `abandoned`: Staff dropped the unfinished quest; its progress is lost and another quest can be accepted.
- **Single Active Quest Invariant**: In this phase, an adventurer may have at most one active (`accepted` or `completed`) quest at a time. Accepting locks the adventurer row, so concurrent requests cannot create two.

### QuestCompletion (`quest_completions` table)
Legacy verification record for admin-reviewed quest submissions. The current Guild quest flow uses `PlayerQuest` and does not write to this table.
- `id`: Unique identifier (CUID)
- `questId`: Foreign key to `Quest` (cascade delete)
- `adventurerId`: Foreign key to `AdventurerProfile` (cascade delete)
- `status`: Enum `QuestCompletionStatus` (`PENDING`, `APPROVED`, `REJECTED`)
- `completedAt`: Timestamp of completion attempt
- `approvedAt`: Timestamp of administrator review
- `approvedBy`: Foreign key to `User` (the administrator who reviewed the submission)

### MeritLedger (`merit_ledgers` table)
Immutable ledger recording all credit and debit changes to an adventurer's Guild Merit.
- `id`: Unique identifier (CUID)
- `adventurerId`: Foreign key to `AdventurerProfile` (cascade delete)
- `amount`: Signed integer reflecting the merit delta (e.g. `+20` for a quest reward)
- `reason`: Descriptive explanation for the adjustment
- `sourceType`: Source classification. Currently written values: `BATTLE_VICTORY`, `QUEST_REWARD` and `TRAINING`
- `sourceId`: Optional reference to the initiating entity (battle ID or `PlayerQuest` ID)
- `createdAt`: Ledger timestamp
- **Design Principle (Ledger Pattern)**: Every merit change must be traced through an immutable ledger entry, enabling full auditability and balance reconstruction. `AdventurerProfile.merit` is a balance cache incremented in the same transaction as the ledger entry; the ledger is the audit source.

### GoldLedger (`gold_ledgers` table)
Every change to an adventurer's gold.
- `id`: Increasing number; entries of one adventurer are in balance order
- `adventurerId`: Foreign key to `AdventurerProfile` (cascade delete)
- `amount`, `balanceAfter`: Signed change and the balance after it
- `sourceType`, `sourceId`: What caused it, unique together, so a source is paid or charged once: `BATTLE_VICTORY` and `TRAINING` (battle ID), `QUEST_REWARD` (`PlayerQuest` ID), `CHEST` (`Chest` ID), `MAZE_CHEST` and `MAZE_SURPRISE` (`MazeVisit` ID), `SHOP_PURCHASE` (`Purchase` ID), `PRIZE_REDEMPTION` / `PRIZE_CANCELLATION` (`PrizeRedemption` ID), `ADMIN_ADJUSTMENT` (`requestId`), `OPENING_BALANCE` (gold from before the ledger, or of a demo adventurer)
- `note`: Boss, quest, item or prize name at the time, or the admin's reason
- `operatorId`: Staff member or admin who did it; for a battle, the one who started it. Empty when that account is deleted
- **Rules**: `GoldService.change` is the only code that changes `AdventurerProfile.gold`. Entries are never edited or deleted; a mistake is corrected with an `ADMIN_ADJUSTMENT`. A change of `0` writes no entry.
- **Audit**: `GET /admin/gold-audit` lists adventurers whose balance differs from their ledger total; normally none.

### PromotionRequest (`promotion_requests` table)
Explicit record capturing an adventurer's request to advance to a higher rank.
- `id`: Unique identifier (CUID)
- `adventurerId`: Foreign key to `AdventurerProfile` (cascade delete)
- `fromRankId`: Foreign key to current `Rank`
- `toRankId`: Foreign key to target `Rank`
- `status`: Enum `PromotionRequestStatus` (`PENDING`, `APPROVED`, `REJECTED`)
- `requestedBy`: Foreign key to `User` (staff member who submitted it; may be the reviewer too)
- `reviewedBy`: Foreign key to `User` (`ADMIN` or guild manager)
- `reviewedAt`: Timestamp of the decision
- `reviewNote`: Optional reason given on rejection
- `celebratedAt`: When the ceremony played on the guild screen; `null` on an approved request means it plays at the adventurer's next guild scan
- `createdAt`: Submission timestamp
- `examWaiverReason`: Why a guild manager let the adventurer skip the exam (optional)
- **Design Principle (No Automatic Rank-Up)**: Reaching a merit threshold does **not** automatically mutate the adventurer's rank. It establishes *eligibility*, which leads to a `PromotionRequest` subject to review.
- **Rules**: One rank at a time; merit is not deducted; at most one `PENDING` request per adventurer (partial unique index, defined only in the migration SQL). Approval checks in one transaction that the request is still pending and that the rank and merit still qualify.

### PromotionExamPass (`promotion_exam_passes` table)
- `id`: CUID primary key
- `adventurerId`, `rankId`: Unique together; the rank the pass allows applying for
- `turnsUsed`, `passedAt`
- **Promotion Exam**: A battle against the guild examiner with the normal combat rules, plus a turn limit: every attack or cast skill is a turn, a fizzled combo is not. It is lost at 0 HP or when the turns run out, can be retried at once and pays no gold, merit or quest progress. Its battle is saved like any other, and the pass in the same transaction as the final blow. Requests already pending are reviewed without an exam.

### Reward (`rewards` table)
Extensible reward catalog skeleton.
- `id`: Unique identifier (CUID)
- `name`: Display name of the reward
- `description`: Optional descriptive text
- `type`: String classifier accommodating future reward mechanisms (`virtual_item`, `physical_reward`, `animation`, `device_action`, `custom`)
- `config`: Optional JSONB structure containing type-specific parameters (e.g., sound/animation assets, peripheral control flags)
- `enabled`: Availability toggle
- `createdAt`, `updatedAt`: Timestamps

### Boss (`bosses` table)
Represents a World Boss adversary encountered at physical challenge nodes.
- `id`: Unique identifier (e.g., `boss-01` / `black-knight`)
- `name`: Display name (e.g., "Black Knight")
- `hp`: Current baseline health points (e.g. `150`)
- `maxHp`: Maximum health points (e.g. `150`)
- `attackPower`: Counter-attacks deal 4/5 to 4/3 of it before armor (`15` gives 12–20)
- `rewardGold`, `rewardMerit`: Paid for each victory (defaults `120` / `10`), editable at `/admin/rewards` with `maxHp` and `attackPower`. A battle uses the values from when it started.
- `trophy`: Shown with the reward (e.g. `Black Knight Medal`); null for none
- `mazeOnly`: Only met in mazes: `POST /battles` refuses it (`400` `MAZE_ONLY_BOSS`)
- `createdAt`, `updatedAt`: Timestamps

### Battle (`battles` table)
Represents an authoritative combat session between an Adventurer (Player) and a Boss.
- `id`: Unique combat identifier (`battle-<uuid>`)
- `playerId`: Foreign key to `AdventurerProfile` (cascade delete)
- `bossId`: Foreign key to `Boss` (cascade delete); null for a promotion exam or training
- `displayId`: Station the battle runs at
- `operatorId`: Staff member who started it (set to null if the account is deleted)
- `turnNumber`: Turns played so far
- `state`: The full battle after the last turn as JSON, including the equipment, level and boss snapshots and the exam's turn limit. A charging element card is left out
- `playerHp`: Current player health in battle
- `bossHp`: Current boss health in battle
- `status`: Combat state string (`active`, `victory`, `defeat`, `completed` for training, `abandoned`)
- `startedAt`: Battle start timestamp
- `endedAt`: Battle termination timestamp (null while active)
- `rewardGold`, `rewardMerit`: Granted upon victory or for a paid training run (`0` otherwise)
- `paidTraining`: A finished training run that counts toward the daily paid runs
- `inMaze`: Fought at a place in a maze; not counted for chest drops
- `rewardItem`: Text/item reward descriptor (e.g. `Black Knight Medal`)
- **Saved Every Turn**: A turn is computed on a copy and saved before anything is shown, so a turn that cannot be saved never happened (`503` `BATTLE_NOT_SAVED`). The final blow shares one transaction with the gold, merit, level and quest progress, or with the exam pass. After an API restart the battle goes on from the last turn; only a charging element card is lost.
- **One Per Station**: At most one `active` battle per `displayId` (partial unique index, defined only in the migration SQL). Starting another returns `409` `BATTLE_IN_PROGRESS`. Abandoning an unfinished battle pays and costs nothing.
- **Training**: A battle against a dummy that has no HP and never hits back, so it cannot be won or lost. It ends as `completed` after its turn limit; skills and levels work as in any battle. The state's `training` holds the turns left, total damage and best single hit. The last turn locks the adventurer, counts today's paid runs (a day in Taiwan, UTC+8) and pays if one is left. It advances no quest.
- **Equipment Stats**: When a battle starts, the player's equipped weapon `attack` and armor `defense` are snapshotted into the battle state. Player damage is `32–45 + attack`; boss counter damage is `max(1, roll − defense)`, with a roll around the boss's `attackPower`.
- **Action Card Combos**: In card mode, each battle keeps an in-memory cast slot (at most one pending element card), a 6-second combo deadline with a server timer, and a 2-second cooldown per physical card. Skills scale the base damage (`element-slash` / `steam-burst` ×1.5, `fire-tornado` ×2) or heal 30 HP (`healing-rain`); `steam-burst` skips the boss counter and a same-element pair fizzles, unless the adventurer learned its secret skill from a chest: `flame-burst` (fire, ×1.75), `water-shield` (water, half the counter) or `gale-step` (wind, no counter). Rules are code constants in `apps/api/src/battles/skills.ts`; each card's result is kept as a `BattleAction`.
- **Skill Level Locks**: The adventurer's level is snapshotted at battle start (`playerLevel`). Each skill has a required level (`apps/api/src/progression/levels.ts`); a combo the adventurer has not learned is cast as `element-bolt` instead and reported as `lockedSkill`. Strike, element bolt and fizzles are always available.
- **Server Authoritative Rule**: Damage, counterattacks, victory, and reward payouts are strictly calculated on the Game Server. Frontend displays and mobile actor terminals act purely as presentation and command triggers.

### BattleAction (`battle_actions` table)
What happened in a battle, one row per start, attack, card and combo timeout.
- `id`: Increasing number
- `battleId`: Foreign key to `Battle` (cascade delete)
- `type`: `START`, `START_EXAM`, `START_TRAINING`, `ATTACK`, `CARD` or `COMBO_EXPIRY`
- `requestId`: Unique; sent by the staff phone. A repeated request returns the saved result and is not played again on the display. Reusing it for another action returns `409` `REQUEST_ID_REUSED`. Null when the server acted by itself
- `result`: The turn, or the card's result and skill, as JSON
- `createdAt`: Timestamp

### TrainingSettings (`training_settings` table)
Rules for training, edited at `/admin/rewards`. A single row, created on the first save; until then the defaults in `TrainingService` apply.
- `id`: Always 1 (check constraint)
- `turnLimit`: Turns in one run (default `5`)
- `rewardGold`, `rewardMerit`: Paid for a finished run (defaults `10` / `5`). A run uses the turns and rewards from when it started.
- `paidRunsPerDay`: Runs per adventurer and day that pay (default `3`); later ones are practice only

### Chest (`chests` table)
A chest an adventurer received, opened by staff at once or at a later guild scan.
- `id`: CUID primary key
- `adventurerId`: Foreign key to `AdventurerProfile` (cascade delete)
- `sourceType`, `sourceId`: `BATTLE_VICTORY` (battle ID), `QUEST_REWARD` (`PlayerQuest` ID) or `MAZE_KING` (`MazeVisit` ID), unique together, so a source gives one chest
- `skillId`, `itemId`, `gold`: What it held, decided when it is opened; exactly one is set by then
- `openedAt`, `openedById`: Null until opened; the staff member is set to null if the account is deleted
- **Drops**: The first boss victory always drops one; later ones by chance, and surely after `maxDryWins` victories without. Saved in the same transaction as the victory or the quest reward. Training and exams drop nothing, and chests are never sold.
- **Contents**: Only secret skills not learned and items not owned; gold when there is none left. Opening locks the adventurer row. Opening again returns the same contents and gives nothing more.
- **Secret Skills**: Learned skills are the opened chests with a `skillId`, unique per adventurer. They work from the next battle on.

### ChestSettings (`chest_settings` table)
Edited at `/admin/rewards`. A single row, created on the first save; until then the defaults in `ChestsService` apply.
- `id`: Always 1 (check constraint)
- `dropPercent`: Chance per boss victory (default `30`); `0` turns boss drops off, the first one too
- `maxDryWins`: Victories without a chest before a sure one (default `3`)
- `skillPercent`, `itemPercent`: Chance of a secret skill or an item (defaults `30` / `30`, at most 100 together); the rest is gold
- `gold`: Gold in a chest (default `50`)

### Maze (`mazes` table) and MazePlace (`maze_places` table)
A maze or dungeon, managed at `/admin/mazes`.
- `mode`: `ON_SITE` (default): the venue is the map; a staff phone at `/staff/maze` is one place, and scanning an adventurer's card there means they arrived. `SCREEN`: the map is on the big screen, walked from the `maze-01` station
- `mapId`: The map of a `SCREEN` maze, one of the three in `apps/api/src/mazes/maze-maps.ts`. Places take its spots in order, from the entrance on; the king gets the king's room
- `keepHp`: HP left after a battle is what the next one starts with, until a defeat fills it up (default `false`; the admin form suggests `true` for `SCREEN`)
- `name`, `story`, `enabled`: Closed mazes are hidden from staff and accept no arrivals
- `kingLast`: The king can only be challenged after every other place is done (default `true`)
- `rewardsPerDay`: Runs per adventurer and day that pay (default `1`); later ones are for fun
- Places have `name`, `story`, `sortOrder` and one `event`: `STORY`, `CHEST` (holds `gold`), `SURPRISE` (pays `gold`; `surprises` are the options it draws from), `ENEMY` or `KING` (`bossId`; at most one king). Places may be visited in any order.

### MazeRun (`maze_runs` table) and MazeVisit (`maze_visits` table)
One adventurer's way through a maze, and the places they arrived at.
- `MazeRun`: `paid` is decided when the run starts, at the first scan of the day (Taiwan, UTC+8) or on starting over after completing it; `completedAt` is set when every place is done, on a `SCREEN` maze already when its king is beaten. `hp` is what `keepHp` carries over (`null` is full)
- `MazeRun` on a map: `position` and `trail` are cells counted from the top left, saved with every move, so the adventurer continues there after a disconnect or another player's turn. `mapId` is the map they belong to; when an admin chose another one, the run starts at its entrance with the places kept. `shownAt` is set on the one run the big screen shows
- `MazeVisit`: One per run and place; `doneAt` is set when the story is shown, the chest is opened or the enemy is beaten; `gold` is what it paid
- **Surprises**: On arrival at a `SURPRISE` place one of its options is drawn with equal chances, first those not played on this run, and kept on the visit (`surprise`, `draw`). `BOXES`: one of three boxes holds a blessing. `ACTION`: a task from `apps/api/src/mazes/surprises.ts`, done when staff say so. `RPS`: rock paper scissors against the slime until someone wins; its hand is drawn beforehand and stays secret. `RIDDLE`: choose fire, water or wind, with a second try after a wrong answer. `tries` keeps what the child chose, so an answer sent twice counts once. Everyone gets the same gold, also after losing or a skip
- **Blessing**: `MazeRun.blessed` makes the next enemy of the run start with 20 HP less. It does not add up, and is used up by a victory or defeat, not by an abandoned battle
- **Pays Once**: `doneAt` changes only once, in the same transaction as the gold, merit and chest. An unpaid run gives nothing. A defeat changes nothing, so the adventurer can try again with full HP.
- **Battles**: Each place is its own station (`maze-<placeId>`), so phones at different places fight at the same time and never touch the stage. A `SCREEN` maze fights at `maze-01`, only with the adventurer on the screen; nobody else can enter until that battle ends. Beating the king of a paid run always gives a chest; other maze enemies drop none. Maze victories count for `defeat_boss` quests on that enemy.

### Stage (`stage` table)
The station the staff phone is operating, so `/display` returns to it after a restart. A single row.
- `id`: Always 1 (check constraint)
- `nodeId`: Station ID, or null for the idle screen
- `updatedAt`: Timestamp

### Item (`items` table)
Catalog definition of an equippable item.
- `id`: Stable slug (e.g., `item-wooden-sword`)
- `name`, `description`: Display text
- `type`: Enum `ItemType` (`WEAPON`, `ARMOR`); also determines the equipment slot
- `attack`, `defense`: Stat bonuses while equipped
- `iconKey`: Optional frontend icon key
- `enabled`: Availability toggle
- `inChests`: Whether chests can hold it (default: `true`); works for items the shop does not sell
- `createdAt`, `updatedAt`: Timestamps

### Shop (`shops` table) & ShopItem (`shop_items` table)
A shop World Node and its listings.
- `Shop`: `id` (e.g., `shop-01`), `name`, `enabled`, timestamps
- `ShopItem`: `shopId` (cascade delete), `itemId`, `price` (gold), optional `requiredRankId` (compared by `Rank.order`), `sortOrder`, `enabled`; unique per (`shopId`, `itemId`)
- **Editing**: Admins create and edit items at `/admin/shop`. Stat changes also apply to adventurers who own the item. The `type` cannot change after creation, because two owned items could end up equipped in one slot. Items are taken off sale (`ShopItem.enabled`) rather than deleted, because owners and purchases refer to them.

### PlayerItem (`player_items` table)
An adventurer's owned item and whether it is equipped.
- `playerId`: Foreign key to `AdventurerProfile` (cascade delete)
- `itemId`: Foreign key to `Item`; unique per (`playerId`, `itemId`), so equipment cannot be owned twice
- `equipped`: At most one equipped item per `ItemType`. Enforced in the service by locking the adventurer row (`SELECT … FOR UPDATE`) before unequipping the slot and equipping the new item.
- `acquiredAt`: Acquisition timestamp

### Purchase (`purchases` table)
Immutable audit record of a gold purchase.
- `playerId`, `shopId`, `itemId`: References
- `price`, `goldBefore`, `goldAfter`: Gold movement
- `requestId`: Unique idempotency key supplied by the terminal; replaying the same key returns the original purchase without charging again
- `createdAt`: Timestamp
- **Transaction Rule**: Debit, `PlayerItem` creation and `Purchase` creation run in one transaction. Gold is debited with a conditional update (`gold >= price`), so concurrent purchases can never overdraw an adventurer.

### Prize (`prizes` table) & PrizeRedemption (`prize_redemptions` table)
Physical prizes handed over on site in exchange for gold. Merit is never spent.
- `Prize`: `name`, `description`, `iconKey`, `price` (gold), `stock`, `perPersonLimit` (default 1), optional `requiredRankId`, `sortOrder`, `enabled`
- `PrizeRedemption`: `prizeId`, `adventurerId` (cascade delete), `prizeName` and `price` as they were at the time, unique `requestId`, `redeemedById` (staff), `createdAt`, `cancelledAt`, `cancelledById` (admin)
- **Transaction Rule**: Redeeming locks the adventurer row, then the prize row, checks limit, stock, rank and gold, and saves the debit, the stock change and the record together. Replaying a `requestId` returns the original redemption.
- **Stock**: Changed by a relative amount (`POST /admin/prizes/:id/stock`), never overwritten by the edit form, so edits are safe while prizes are handed over.
- **Cancelling**: Only admins, once per redemption. Returns the gold paid, puts one prize back in stock and frees the per-person limit.

### ActionCard (`action_cards` table)
A shared venue action card — "what am I doing", as opposed to `Credential` — "who am I". Not owned by any adventurer.
- `id`: Unique identifier (CUID)
- `value`: Unique token printed on the physical carrier (QR code or NFC URI record `https://<site>/c/action/<value>`), e.g. `card-fire-001`
- `type`: Enum `ActionCardType` (`STRIKE`, `FIRE`, `WATER`, `WIND`)
- `label`: Optional printed label for on-site identification
- `enabled`: Availability toggle
- `createdAt`, `updatedAt`: Timestamps

---

### Story Independence & Generic Platform Design
While the current UI theme is styled as an **Adventurer Guild**, all backend data models and domain abstractions remain story-independent and serve as the baseline primitives for the broader **Physical RPG Platform** (detailed in [docs/game-design.md](../game-design.md)):
- `Credential`, `Rank`, `Quest`, `QuestCompletion`, `MeritLedger`, `PromotionRequest`, and `Reward` are generic platform primitives.
- Story-specific flavor (e.g., "公會任務", "冒險者公會", "S 級冒險者") belongs strictly in the frontend display and localized presentation layers.
- **Mapping to the Unified Physical RPG Model**:
  - **Player**: Mapped to `User` + `AdventurerProfile` + `Credential` (physical token identifier, e.g., NFC card resolved via decoupled Scanner).
  - **World Node (Input / Actor / Output)**: Currently, the platform implements the baseline *Adventurer Guild* node. Future iterations generalize nodes into a unified `World Node` tripartite structure:
    - *Input*: Decoupled `Scanner` resolving Adventure ID tokens.
    - *Actor Control*: Live staff mobile operation terminal (`Actor Mode`).
    - *Output*: Presentation endpoints (`Display Node`, expanding to `World Output Node` with audio/light/mechanics).
  - **Interaction & Rule**: Implemented today via Guild quest acceptance / reward claiming and server-authoritative Boss battles. Future nodes will support dynamic interactions (purchases, Boss duels, buff acquisitions) evaluated by a dynamic Rule Engine.
  - **Dual-Track Economy**: `MeritLedger` models enduring status (**Merit**). Expendable currency (**Coins**) is stored as `AdventurerProfile.gold`, granted by battles and quests and spent at shops and on prizes (every change recorded in `GoldLedger`); minigame spending is not implemented yet.
- Core business logic and database tables remain reusable for future alternative game templates (e.g., sci-fi, corporate onboarding, school treasure hunts, live camp RPGs).

---

## 3. Authentication & Authorization Flow (Phase 3)

The platform implements a lightweight token-based authentication mechanism designed specifically for the MVP.

```text
1. Client POST /api/v1/auth/login { username, password }
   └─► API validates with bcryptjs against User.passwordHash
   └─► Returns { accessToken (JWT), user }

2. Client requests protected endpoints with header:
   Authorization: Bearer <accessToken>
   └─► JwtAuthGuard verifies JWT signature and resolves current user
   └─► RolesGuard enforces role permissions (USER / STAFF / ADMIN)

3. Client GET /api/v1/auth/me
   └─► Returns current User with AdventurerProfile, Rank, and Credentials
```

### Role Enforcement (Backend vs Frontend)
- Security is strictly enforced on the API layer via `RolesGuard` and `@Roles(...)`.
- `USER` accounts cannot access protected `ADMIN` endpoints (e.g., `GET /api/v1/admin/summary` returns `403 Forbidden`).
- Administrative write endpoints (`POST /api/v1/users`, `POST /api/v1/users/staff`, `POST /api/v1/adventurers`, `POST /api/v1/adventurers/register`, `POST /api/v1/credentials`) are also `ADMIN`-only. `POST /api/v1/users` never accepts a client-supplied `role`; new accounts are always `USER`, and `POST /api/v1/users/staff` always creates `STAFF`.
- Card tokens act as the adventurer's password at every station, so reading adventurers or credentials requires `STAFF` or `ADMIN`, and the public events never include `credentialValue`.
- Access tokens carry the user's `tokenVersion`. Resetting or changing a password increments it, so older tokens are refused; `PUT /auth/password` returns a new one for the caller.
- The API refuses to start when `JWT_SECRET` is missing, shorter than 32 characters or the public example, unless `SEED_DEMO_DATA=true`.
- Wrong passwords are limited over 15 minutes: 10 per account from one address and 100 per address (an IPv6 /64 counts as one). Successful logins do not count. The counters live in API memory. The address is the one Nginx sees, so another proxy or CDN in front makes all visitors share one address until Nginx is configured to restore it.
- World node write endpoints (battles, shops, guild scan, quest accept / claim / confirm / abandon, equipment, stage, shop preview, station clear) accept `STAFF` or `ADMIN` only, via the `@StaffOnly()` decorator; `USER` gets `403`, a missing token `401`.
- Frontend route hiding provides user experience separation, but is backed by server-side authorization.

---

## 4. API Endpoints

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Public | Health check |
| `POST` | `/api/v1/auth/login` | Public | Authenticate with username and password; `429 TOO_MANY_LOGIN_ATTEMPTS` after repeated failures |
| `GET` | `/api/v1/auth/me` | Authenticated | Retrieve current user profile, rank, and credentials |
| `PUT` | `/api/v1/auth/password` | **ADMIN only** | Change the caller's own password (`currentPassword`, `newPassword`) and return a new access token; every other session is signed out |
| `POST` | `/api/v1/auth/logout` | Public | Stateless logout acknowledgement (client discards the token) |
| `GET` | `/api/v1/admin/summary` | **ADMIN only** | Retrieve administrative overview metrics |
| `POST` | `/api/v1/users` | **ADMIN only** | Create a `USER` account (`role` is not accepted) |
| `POST` | `/api/v1/users/staff` | **ADMIN only** | Create a `STAFF` account (password of at least 8 characters) |
| `GET` | `/api/v1/users/staff` | **ADMIN only** | List staff accounts |
| `PUT` | `/api/v1/users/staff/:id/password` | **ADMIN only** | Set a new password (at least 8 characters) and sign the account out everywhere |
| `GET` | `/api/v1/users/:id` | **ADMIN only** | Get a sanitized user by ID |
| `GET` | `/api/v1/ranks` | Public | List all ranks sorted by order |
| `GET` | `/api/v1/ranks/:id` | Public | Get rank details |
| `PATCH` | `/api/v1/ranks/:id/exam` | **ADMIN only** | Set the promotion exam (`examRequired`, `examHp`, `examTurnLimit`) from the next exam on |
| `GET` | `/api/v1/adventurers` | **STAFF / ADMIN** | List adventurers (with rank, sanitized user, credentials) |
| `POST` | `/api/v1/adventurers` | **ADMIN only** | Create an adventurer profile for an existing user |
| `POST` | `/api/v1/adventurers/register` | **ADMIN only** | Create the user, the profile and the first card from a `displayName` (optional `rankId`) |
| `GET` | `/api/v1/adventurers/:id` | **STAFF / ADMIN** | Get adventurer by ID |
| `GET` | `/api/v1/adventurers/:id/credentials` | **STAFF / ADMIN** | List credentials for a specific adventurer |
| `GET` | `/api/v1/credentials` | **STAFF / ADMIN** | List credentials (optional `adventurerId` filter) |
| `GET` | `/api/v1/credentials/:id` | **STAFF / ADMIN** | Get credential by ID |
| `POST` | `/api/v1/credentials` | **ADMIN only** | Register a credential (`QRCODE`, `RFID`, or `NFC`) |
| `PATCH` | `/api/v1/credentials/:id` | **ADMIN only** | Disable a lost card or enable it again (`enabled`) |
| `POST` | `/api/v1/credentials/:id/replace` | **ADMIN only** | Disable the card and issue a new one for the same adventurer |
| `POST` | `/api/v1/credentials/validate` | Public | Resolve a credential value to a player |
| `GET` | `/api/v1/quests` | Public | List enabled quests |
| `GET` | `/api/v1/quests/:id` | Public | Get quest details |
| `POST` | `/api/v1/player-quests` | **STAFF / ADMIN** | Accept a quest by `credentialValue` or `playerId` |
| `GET` | `/api/v1/player-quests/player/:playerId` | Public (terminal) | Get the player's active quest |
| `POST` | `/api/v1/player-quests/:id/claim` | **STAFF / ADMIN** | Claim a completed quest's reward; claiming again pays nothing and returns `alreadyClaimed: true` |
| `POST` | `/api/v1/player-quests/:id/confirm` | **STAFF / ADMIN** | Confirm a `staff_confirm` quest and pay its reward in one step |
| `POST` | `/api/v1/player-quests/:id/abandon` | **STAFF / ADMIN** | Abandon an unfinished quest |
| `POST` | `/api/v1/guild/scan` | **STAFF / ADMIN** | Guild terminal scan: player, active quest, available quests, unopened chests, inventory; publishes `guild.scanned` |
| `GET` | `/api/v1/shops/:shopId` | Public | Shop catalog (items, price, required rank) |
| `GET` | `/api/v1/admin/shops/:shopId/items` | **ADMIN only** | Every item in the shop, those off sale included, with `ownerCount` |
| `POST` | `/api/v1/admin/shops/:shopId/items` | **ADMIN only** | Create an item; publishes `shops.changed` |
| `PUT` | `/api/v1/admin/shops/:shopId/items/:itemId` | **ADMIN only** | Edit an item or take it off sale (`enabled`); publishes `shops.changed` |
| `POST` | `/api/v1/shops/:shopId/scan` | **STAFF / ADMIN** | Shop scan: player, equipment, offers with `lockedReason`; publishes `shop.scanned` |
| `POST` | `/api/v1/shops/:shopId/preview` | **STAFF / ADMIN** | Highlight the item being confirmed on the shop display (`itemId` or `null`); publishes `shop.item_previewed` |
| `POST` | `/api/v1/shops/:shopId/purchases` | **STAFF / ADMIN** | Buy an item by `credentialValue` + `requestId`, optionally equipping it |
| `GET` | `/api/v1/players/:playerId/inventory` | Public | Inventory, equipment and total attack / defense |
| `POST` | `/api/v1/players/:playerId/equipment` | **STAFF / ADMIN** | Equip a `playerItemId`, replacing the same slot |
| `DELETE` | `/api/v1/players/:playerId/equipment/:slot` | **STAFF / ADMIN** | Unequip `WEAPON` or `ARMOR` |
| `GET` | `/api/v1/bosses` | Public | List bosses |
| `GET` | `/api/v1/bosses/:id` | Public | Get boss details |
| `PATCH` | `/api/v1/bosses/:id` | **ADMIN only** | Set `maxHp`, `attackPower`, `rewardGold` and `rewardMerit`, from the next battle on |
| `POST` | `/api/v1/battles/scan` | **STAFF / ADMIN** | Resolve a player and announce the scan to a display |
| `POST` | `/api/v1/battles` | **STAFF / ADMIN** | Start a battle; needs a `requestId`. `409` `BATTLE_IN_PROGRESS` while the station has an unfinished one |
| `GET` | `/api/v1/battles/active` | **STAFF / ADMIN** | The unfinished battle at `displayId`, or `null` |
| `POST` | `/api/v1/battles/exam` | **STAFF / ADMIN** | Start the exam for the adventurer's next rank (`409` `MERIT_TOO_LOW`, `EXAM_NOT_REQUIRED`, `EXAM_PASSED`, `PROMOTION_PENDING`, `MAX_RANK`) |
| `POST` | `/api/v1/battles/training` | **STAFF / ADMIN** | Start a training run at the dummy; needs a `requestId` |
| `POST` | `/api/v1/battles/maze` | **STAFF / ADMIN** | Fight the enemy at a `placeId` the adventurer arrived at; needs a `requestId` (`409` `NOT_ARRIVED`, `PLACE_DONE`, `NO_ENEMY_HERE`) |
| `GET` | `/api/v1/mazes` | **STAFF / ADMIN** | Open mazes with their places |
| `POST` | `/api/v1/mazes/places/:id/arrive` | **STAFF / ADMIN** | An adventurer showed their card at a place; returns `ready`, `done`, `locked` or `completed` with the progress. `startOver` begins a new run after a completed one |
| `POST` | `/api/v1/mazes/visits/:id/open-chest` | **STAFF / ADMIN** | Open the small chest at a place; opening it again pays nothing more |
| `POST` | `/api/v1/mazes/visits/:id/surprise` | **STAFF / ADMIN** | Play a surprise: `choice` (0 to 2) for a box, a hand (scissors, rock, paper) or an element (fire, water, wind), or `card` for a scanned element card; `turn` is how many tries the phone has seen, so a resent answer changes nothing; `skip` for gold without a blessing (`409` `NO_SURPRISE_HERE`, `NOT_AN_ELEMENT`) |
| `POST` | `/api/v1/mazes/visits/:id/another-task` | **STAFF / ADMIN** | Swap an `ACTION` task for another one (`409` `NO_TASK_HERE`) |
| `POST` | `/api/v1/mazes/:id/enter` | **STAFF / ADMIN** | Bring an adventurer to the big screen, at the entrance or where they left; `startOver` as above (`409` `BATTLE_IN_PROGRESS`, `WRONG_MAZE_MODE`) |
| `GET` | `/api/v1/mazes/walk` | **STAFF / ADMIN** | The adventurer on the big screen, or `null` |
| `POST` | `/api/v1/mazes/walk/move` | **STAFF / ADMIN** | Walk in a `direction` to the next junction, place or wall. A `from` that is not the current position changes nothing, so a resent move counts once (`409` `NOBODY_WALKING`, `MAP_CHANGED`, `BATTLE_IN_PROGRESS`) |
| `POST` | `/api/v1/mazes/walk/leave` | **STAFF / ADMIN** | Free the big screen; the adventurer can continue later that day |
| `GET` | `/api/v1/admin/mazes` | **ADMIN only** | Every maze, closed ones included |
| `GET` | `/api/v1/admin/mazes/maps` | **ADMIN only** | The maps and how many places fit on each |
| `POST` | `/api/v1/admin/mazes` | **ADMIN only** | Create a maze with its places |
| `PUT` | `/api/v1/admin/mazes/:id` | **ADMIN only** | Save a maze; places with an `id` keep their visits, places left out are removed |
| `DELETE` | `/api/v1/admin/mazes/:id` | **ADMIN only** | Delete a maze and its progress |
| `GET` | `/api/v1/training/settings` | Public | Training rules (`turnLimit`, `rewardGold`, `rewardMerit`, `paidRunsPerDay`) |
| `PUT` | `/api/v1/training/settings` | **ADMIN only** | Change them; turns and rewards from the next run on, the daily limit at once |
| `POST` | `/api/v1/chests/:id/open` | **STAFF / ADMIN** | Open a chest and publish `chest.opened` to `displayId` (query, default `guild-01`); opening again returns the same contents |
| `GET` | `/api/v1/admin/chest-settings` | **ADMIN only** | Chest chances and gold |
| `PUT` | `/api/v1/admin/chest-settings` | **ADMIN only** | Change them, effective at once |
| `POST` | `/api/v1/battles/:id/attack` | **STAFF / ADMIN** | Resolve one attack turn; needs a `requestId` |
| `POST` | `/api/v1/battles/:id/cards` | **STAFF / ADMIN** | Play an action card (`charged` / `cast` / `fizzled` / `cooldown`); needs a `requestId` |
| `POST` | `/api/v1/battles/:id/abandon` | **STAFF / ADMIN** | Give up an unfinished battle without reward |
| `GET` | `/api/v1/action-cards` | Public | List enabled action cards |
| `GET` | `/api/v1/status/levels` | Public | Level merit thresholds and skills with their unlock level (idle status and boss screens) |
| `POST` | `/api/v1/status/scan` | Public (terminal) | `/status` kiosk and status station scan: level progress, learned / locked skills, secret skills (hidden until learned), NEW flags; marks the level as seen and publishes `status.viewed` |
| `GET` | `/api/v1/prizes` | Public | Prizes open for redemption, with price and stock |
| `POST` | `/api/v1/prizes/scan` | **STAFF / ADMIN** | Resolve an adventurer and list prizes with the reason a prize is locked; publishes `prize.scanned` |
| `POST` | `/api/v1/prizes/preview` | **STAFF / ADMIN** | Highlight a prize on the prize display (`prizeId` or `null`) |
| `POST` | `/api/v1/prizes/redemptions` | **STAFF / ADMIN** | Redeem a prize for gold; idempotent by `requestId`; publishes `prize.redeemed` |
| `GET` | `/api/v1/prizes/redemptions/mine` | **Authenticated** | The signed-in adventurer's own redemptions |
| `GET` | `/api/v1/admin/prizes` | **ADMIN only** | Every prize, closed ones included, with `redeemedCount` |
| `POST` | `/api/v1/admin/prizes` | **ADMIN only** | Create a prize; publishes `prizes.changed` |
| `PUT` | `/api/v1/admin/prizes/:id` | **ADMIN only** | Edit, open or close a prize (stock is not changed) |
| `POST` | `/api/v1/admin/prizes/:id/stock` | **ADMIN only** | Add to or take from the stock (`change`) |
| `GET` | `/api/v1/admin/prize-redemptions` | **ADMIN only** | Latest 200 redemptions, optionally by adventurer name (`search`) |
| `POST` | `/api/v1/admin/prize-redemptions/:id/cancel` | **ADMIN only** | Cancel a redemption: gold and stock are returned |
| `GET` | `/api/v1/admin/adventurers/:id/gold` | **ADMIN only** | Balance and latest 200 gold ledger entries |
| `POST` | `/api/v1/admin/adventurers/:id/gold` | **ADMIN only** | Add or take gold with a `reason`; idempotent by `requestId` |
| `GET` | `/api/v1/admin/gold-audit` | **ADMIN only** | Adventurers whose balance does not match the ledger |
| `GET` | `/api/v1/leaderboard` | Public | Top ten adventurers by accumulated merit (place, display name, rank, level, merit) |
| `GET` | `/api/v1/stage` | Public | Station the staff console is operating (`nodeId` or `null`) |
| `PUT` | `/api/v1/stage` | **STAFF / ADMIN** | Switch station (`guild-01`, `shop-01`, `training-01`, `boss-01`, `status-01`, `leaderboard-01`, `prize-01`, `maze-01` or `null`); broadcasts `stage.changed` |
| `POST` | `/api/v1/stage/clear` | **STAFF / ADMIN** | Return one station's big screen to idle (`station.cleared`); does not change the current station |
| `GET` | `/api/v1/battles/:id` | Public (terminal) | Get battle state |
| `GET` | `/api/v1/promotions/mine` | Authenticated | The caller's own promotion and exam status |
| `GET` | `/api/v1/events/status` | Public | Number of connected screens (realtime events are at `/ws`) |

> [!WARNING]
> Endpoints marked **Public (terminal)** are used by on-site terminals without authentication: the `/status` kiosk, and read-only queries from the staff terminals. Endpoints that change game state require a `STAFF` or `ADMIN` token.
>
> Shop, inventory and action card endpoints have no in-memory fallback: they return `503` (`DATABASE_UNAVAILABLE`) when the database is unreachable. Their error bodies include a machine-readable `code` (e.g., `INSUFFICIENT_GOLD`, `RANK_REQUIRED`, `ALREADY_OWNED`, `ITEM_NOT_AVAILABLE`, `REQUEST_ID_REUSED`, `CREDENTIAL_DISABLED`, `BATTLE_NOT_FOUND`, `BATTLE_NOT_ACTIVE`, `CARD_NOT_FOUND`, `CARD_DISABLED`).

> [!IMPORTANT]
> **Data Exposure Policy**: Password hashes (`passwordHash`) are strictly excluded from all public API outputs via `select` projections and `sanitizeUser` utilities.

---

## 5. Web Routes & Protected Layouts

- `/login`: Public login form with quick demo autofill buttons.
- `/user`: Mobile-first Adventurer Dashboard. Displays display name, rank, guild merit, credential status, and read-only equipment / backpack.
- `/user/profile`, `/user/quests`, `/user/rewards`: Adventurer sub-pages (rewards lists prizes and the adventurer's own redemptions).
- `/admin`: Guild Administration Console with sidebar navigation for Dashboard, Adventurers, Ranks, Credentials, Staff, Quests, Mazes, Promotions, and Rewards.
- `/staff`: Staff console (`STAFF` / `ADMIN`): one phone switches between the guild, shop, training, boss, status, leaderboard and prize stations.
- `/staff/maze`: A phone that is one place in a maze (`STAFF` / `ADMIN`).
- `/guild`, `/actor/boss`, `/actor/shop/:shopId`: On-site staff terminals (`STAFF` / `ADMIN`).
- `/status`, `/display`, `/display/:displayId`: Public on-site screens (no login required). `/display` follows the staff console's station; `/display/guild-01`, `/display/training-01`, `/display/status-01`, `/display/leaderboard-01`, `/display/prize-01` and `/display/maze-01` are the guild, training, status, leaderboard, prize and maze big screens.

### Routing Guard Logic
- Unauthenticated users accessing `/user`, `/admin`, `/staff`, `/guild` or `/actor/*` are redirected to `/login`; staff pages add `?next=` so login returns there.
- `/status` and `/display/*` bypass the login guard.
- Each role only opens its own pages: `USER` cannot open `/admin` or staff pages, `STAFF` cannot open `/admin` or `/user`; violations redirect to the role home.
- Authenticated users accessing `/login` or `/` are routed to their respective role home (`/user`, `/staff` or `/admin`).

---

## 6. Current PWA Capabilities & Known Limitations

### PWA Capabilities
- Valid web app manifest (`manifest.webmanifest`) generated by `vite-plugin-pwa`.
- Automatic service worker caching of application shell assets.
- Installable as a standalone app on supported mobile and desktop browsers.
- App icon: guild crest logo (`public/favicon.svg`) with `any` (192 / 512) and `maskable` (512) manifest icons, plus `apple-touch-icon-180x180.png` for iOS home screens.

### Known Limitations & Scope Discipline
- **Quest Workflow**: Acceptance, boss-defeat progress, staff confirmation, abandoning, and reward claiming are implemented through `PlayerQuest` at `/guild`. Admins manage quests at `/admin/quests`. `QuestCompletion` review is not implemented. `/user/quests` is a read-only quest list.
- **Guild Merit Ledger**: Battle victories and quest claims write `MeritLedger` entries and increment the cached `AdventurerProfile.merit`.
- **Levels vs Ranks**: Levels rise automatically with merit and unlock battle skills; ranks still require promotion review. Physical skill card handout is not tracked.
- **Promotions**: Staff submit and admins or guild managers review promotions at `/guild`; admins also at `/admin/promotions`. **No automatic rank-up logic exists.** Winning the promotion exam only allows applying.
- **Rewards**: `Reward` model exists as an extensible schema skeleton; reward fulfillment, physical dispenser triggers, and animation playback are deliberately not implemented in this phase.
- **Shop & Equipment**: One shop (`shop-01`) sells weapons and armor; equipping happens at purchase time or at `/guild`. Selling back, consumables, stock limits, quest-unlocked items and admin item management are not implemented. Battle reward items (e.g. `Black Knight Medal`) are not added to the inventory.
- **Hardware Integration**: QR Codes are scanned with the device camera in the browser (`/guild`, `/actor/boss`, `/actor/shop/:shopId`) or entered manually. `/actor/boss` card mode can also read NFC tags through Web NFC (Chrome on Android only). No RFID readers, USB / Bluetooth NFC readers or native drivers exist yet.
