# Adventure Platform

Adventure Platform (`adventure-platform`) 是一個**實體 RPG 遊戲平台／引擎（Physical RPG Platform / Physical MMORPG Engine）**。

其核心理念並非讓冒險者低頭盯著手機螢幕操作傳統手遊，而是利用實體卡片識別、手機端世界角色終端、大螢幕呈現、真人 NPC/GM、實體空間與遊戲後端引擎，讓**「現實世界本身成為遊戲世界」**。

### 核心定位與設計理念
- **實體身分識別（Adventure ID & QR Credential）**：冒險者持有一張實體 Adventure Card。**第一階段 MVP 採用印製之靜態 QR Code 作為身分憑證**，透過手機／設備內建鏡頭掃描辨識，快速驗證端到端遊戲循環；架構上嚴格將 Adventure ID（玩家核心身分）與 QR Code（實體載體）解耦，未來可平滑升級為 NFC 晶片卡而無需重構核心業務邏輯。
- **輸入端解耦（Scanner Abstraction）**：輸入端抽象為 `Scanner` 介面（Camera QR Scanner、Manual Debug Mode 以及未來的 NFC Scanner），遊戲邏輯（戰鬥、商店、公會、任務）只依賴解析後的冒險者身分。
- **世界角色終端（World Actor - Control）**：世界中的 NPC、店主、Boss、神官、守衛與 GM 由工作人員或玩家拿手機扮演（支援動態切換 `Actor Mode`）。手機是真人角色用來掃描冒險者 ID、判定規則、結算挑戰與操作遊戲的專用**控制終端（Control）**。
- **世界呈現裝置（Display Node - Presentation）**：電視、螢幕、平板或投影機作為世界呈現窗口，將數位世界的狀態、戰鬥與事件即時渲染至現實實體空間。**控制（Actor Device）與呈現（Display Node）嚴格職責分離**。
- **統一節點抽象（World Node）**：將武器店、防具店、公會、神殿、寶箱、Boss、傳送門、幸運屋等設施統一抽象為 `Input (Scanner) + Actor Control + Output (Display Node)` 架構。
- **雙軌通訊與事件驅動**：操作指令（Command）採標準 REST API，即時視覺事件（Realtime Event）採 WebSocket 廣播，Display 端點保持輕量化無狀態渲染。
- **雙軌資源與經濟體系**：
  - **金幣（Coins）**：高頻可消耗流通資源，用於購買裝備、藥品、服務與休閒活動。
  - **功績（Merit）**：不易被消耗之世界地位、聲望與資格累積，用於階級晉升（Rank Up）、解鎖高階委託、特殊商店與挑戰 Boss 資格。
- **首個 MVP 落地案例（Use Case）**：平台首個具體應用為「兒童冒險與獎勵系統（`games/kids-adventure`）」，作為概念驗證（PoC/MVP），同時底層架構完整具備支撐大型展演、營隊、主題商場等通用實境 RPG 之擴充能力。
- **詳細設計文件**：請參閱完整遊戲設計紀錄 [docs/game-design.md](docs/game-design.md)。

---

### 目前實作進度
- **Phase 1**：技術基底建立完成（React + Vite + PWA、NestJS Modular Monolith、PostgreSQL 16、Prisma、pnpm workspace、Docker Compose）。
- **Phase 2**：核心身分與冒險者領域模型完成（User、AdventurerProfile、Rank、Credential，包含資料庫遷移與開發 Seed 資料）。
- **Phase 3**：身分驗證與角色化前端版面完成（JWT Token 認證、角色權限守衛、/login、/user 冒險者儀表板、/admin 公會管理控制台）。
- **Phase 4**：MVP 遊戲領域骨架完成（Quest、QuestCompletion、MeritLedger、PromotionRequest、Reward，建立資料庫遷移與完整驗證）。
- **Local Feedback**：前端通用即時視覺回饋模型建立完成（`FeedbackEvent`、`GameFeedbackOverlay`、`quest-complete` 動效）。原本串接的 `POST /api/v1/quests/:id/complete` 已於 Guild + Quest Vertical Slice 移除，任務流程改由 `/guild` 終端與 `PlayerQuest` 完成；`GameFeedbackOverlay` 與 `questCompletionToFeedbackEvent` 目前沒有頁面使用，保留為擴充點。
- **已完成：Boss Vertical Slice MVP (首個實體互動閉環)**：
  - 驗證完整實體遊戲閉環：**QR Adventure Card → Boss Actor 掃描 → Game Server 辨識玩家 → 建立 Battle → Boss Actor 操作戰鬥 → Server 計算結果 → WebSocket 推送事件 → Boss Display 即時顯示 → Battle 結束 → 更新 Player State → 發放 Gold / Merit**。
  - **世界角色終端 (World Actor)**：`/actor/boss`（支援相機 QR 掃描與 Manual Credential Input 雙模式，大按鈕單手操作）。
  - **世界呈現終端 (Display Node)**：`/display/boss-01`（TV / 大螢幕沉浸式 RPG HUD、HP 動畫、受擊震動、飄字、勝利結算與獎勵顯示、自動重置計時器）。
  - **即時通訊中樞**：WebSocket Gateway（`@nestjs/platform-ws`），統一規格推播 `player.scanned`、`battle.*`、`reward.*`、`quest.*`（Shop 切片新增 `shop.purchase_completed`、`equipment.changed`；Action Card 切片新增 `card.scanned`、`skill.cast`、`skill.fizzled`；Progression 切片新增 `adventurer.level_up`）。
  - **Server 決定權威**：戰鬥數值、HP 扣減、勝負判定、金幣與功績發放均由後端權威計算與寫入資料庫及 MeritLedger。
- **已完成：Guild + Quest Vertical Slice MVP (首個完整 RPG Gameplay Loop)**：
  - 串起第一個端到端可玩遊戲循環：**Adventure Card → 公會掃 QR (`/guild`) → 顯示角色狀態 → 接任務 (`POST /api/v1/player-quests`) → 前往 Boss 討伐場 (`/actor/boss` + `/display/boss-01`) → 擊敗黑騎士 → Server 權威自動累加進度並切換至 `completed` (`quest.completed`) → 回公會再次掃卡 (`POST /api/v1/guild/scan`) → 顯示「委託完成」→ 點擊「領取報酬」(`POST /api/v1/player-quests/:id/claim`) → 獲得 Gold / Merit / MeritLedger 寫入**。
  - **公會實體終端機 (Guild Terminal)**：`/guild`（適合平板、筆電與固定 Kiosk 終端，相機 QR 掃描與測試卡片切換、冒險者狀態、任務接取、進度條與華麗任務完成領獎動效）。
  - **Server 決定權威與解耦架構**：Boss 戰鬥模組、Boss Actor 與 Boss Display 完全不包含 Quest 規則；戰鬥勝利經由 Domain Handler 自動更新任務進度並推播 WebSocket 事件。
  - **獎勵所有權明確分離 (Reward Ownership)**：明確劃分 Battle Reward（擊敗 Boss 直接獲得）與 Quest Reward（公會委託達成領取）。
  - **防重複完成與重複領獎保護 (Double Claim Protection)**：領獎以資料庫條件更新（`COMPLETED` → `CLAIMED`）與發放金幣、功績、帳本紀錄在同一筆交易完成，並行請求只會發放一次，重複領取會顯示「已領取」；寫入失敗時整筆還原、不推送事件，任務仍可再次領獎。領獎不使用記憶體 fallback，資料庫不可用時回 `503`。
- **已完成：Shop + Equipment Vertical Slice MVP (首個金幣消費閉環)**：規格見 [docs/specs/shop-equipment.md](docs/specs/shop-equipment.md)。
  - 閉環：**戰鬥／任務取得金幣 → 店主 `/actor/shop/shop-01` 掃卡 → 依階級、金幣與持有狀態顯示可購清單 → 確認購買（可立即裝備）→ `/display/shop-01` 播放購得動效 → 於 `/guild` 換裝 → 下一場 Boss 戰套用裝備數值**。
  - **裝備欄位**：武器（`WEAPON`，加攻擊）與防具（`ARMOR`，減少 Boss 反擊傷害，最低 1 點）；裝備數值於開戰時快照。
  - **交易安全**：以條件扣款（`gold >= price`）與 `requestId` 冪等鍵防止超扣與重複扣款，每筆交易寫入 `Purchase` 稽核紀錄。
  - **資料庫必要**：商店與背包 API 不使用記憶體 fallback，資料庫不可用時回 `503`。
- **已完成：Action Card Battle Vertical Slice MVP (刷卡即時回饋與實體行動卡)**：規格見 [docs/specs/action-card-battle.md](docs/specs/action-card-battle.md)。
  - **即時刷卡回饋**：`/actor/boss`、`/actor/shop`、`/guild` 在本地解碼成功的瞬間播放震動、音效與畫面閃光，不等待 API。
  - **行動卡戰鬥**：`/actor/boss` 新增「卡片攻擊」模式（相機連續掃描、Android Chrome Web NFC 選配、手動卡片按鈕）。攻擊卡立即攻擊；元素卡（火／水／風）在 6 秒內與第二張卡組合為技能（火焰龍捲、蒸氣爆發、治癒之雨、元素斬），同元素兩張為魔法失控，單張逾時自動施放元素彈。
  - **Server 權威**：卡槽、組合計時器與同卡 2 秒冷卻由後端記憶體管理，同一場戰鬥的刷卡、按鈕攻擊與逾時結算依序處理。
  - **大螢幕**：`/display/boss-01` 新增卡槽、組合倒數圈與技能／失控演出（支援 `prefers-reduced-motion`）。
- **已完成：Adventurer Progression Vertical Slice MVP (等級成長與技能解鎖)**：規格見 [docs/specs/adventurer-progression.md](docs/specs/adventurer-progression.md)。
  - **等級由功績換算**：Lv1 0、Lv2 20、Lv3 50、Lv4 100、Lv5 160；擊敗 Boss 與領取任務獎勵時同步更新，升級時發送 `adventurer.level_up`，Boss 大螢幕與公會終端顯示 LEVEL UP 與新技能。
  - **技能依等級解鎖**：元素斬 Lv2、火焰龍捲 Lv3、治癒之雨 Lv4、蒸氣爆發 Lv5。Boss 戰開戰時快照等級，尚未學會的組合改放元素彈並提示。
  - **`/status` 自助終端**：小朋友刷 ID 卡看等級、升級進度、已學會與未解鎖的技能卡；升級後第一次刷卡播放 LEVEL UP 演出並標示 NEW。
- **已完成：Staff Console Vertical Slice MVP (一人一機扮演所有崗位)**：規格見 [docs/specs/staff-console.md](docs/specs/staff-console.md)。
  - **工作人員總控台 `/staff`**：`STAFF` 帳號登入後，以手機切換扮演公會、商店、Boss 與狀態查詢四個崗位，各崗位沿用既有操作畫面；開發與示範環境另有測試卡按鈕，可作為統一測試入口。
  - **跟隨模式大螢幕 `/display`**：伺服器記錄目前崗位（`GET`／`PUT /api/v1/stage`），切換時推送 `stage.changed`，大螢幕同步切到該崗位畫面；重新整理或斷線重連後以伺服器狀態為準，未選崗位時顯示「冒險者世界」待機畫面。
  - **新增大螢幕**：公會 `/display/guild-01`（委託告示板；刷卡後顯示冒險者狀態、裝備與委託進度；接任務／完成委託／升級演出）與狀態查詢 `/display/status-01`（等級與技能卡牆，資料來自 `status.viewed`）。
  - **大螢幕待機時也顯示完整資訊**：冒險者先看大螢幕再決定，所以待機畫面不再只是等待：商店顯示完整商品一覽（價格、數值、階級需求），公會顯示委託告示板，Boss 關顯示 Boss 數值與行動卡技能組合表，狀態查詢顯示各等級的功績門檻與解鎖技能（`GET /api/v1/status/levels`）。
  - **大螢幕與手機同步**：冒險者可能只看大螢幕，商店大螢幕刷卡後顯示金幣與完整商品陳列（含鎖定原因），店員點選商品時同步放大；公會大螢幕顯示與櫃台手機相同的狀態、裝備與委託；按「下一位」或「換卡」時大螢幕回到待機（`shop.scanned`、`shop.item_previewed`、`guild.scanned`、`station.cleared`）。
  - **相機刷卡**：各崗位統一使用 `useQrScanner`，優先用瀏覽器內建 `BarcodeDetector`（Android Chrome），不支援時（iPhone Safari、桌機）改用 jsQR 解碼；切換崗位會釋放前一個崗位的相機與 NFC。
  - **NFC 刷卡（Android Chrome）**：公會、商店、Boss 身分辨識與狀態崗位都可用 Web NFC 讀冒險者卡（卡片需寫入 `https://<網域>/c/player/<憑證>` 的 NDEF 網址記錄），讀到一張卡後自動停止感應；Boss 戰鬥中的行動卡也可用 NFC。iPhone 瀏覽器不支援 Web NFC，只能刷 QR。
  - **權限**：會改變遊戲狀態的世界節點端點（戰鬥、商店、公會、任務、裝備）改為僅限 `STAFF` 或 `ADMIN`；`/guild`、`/actor/*` 需登入；`/status` 與所有 `/display/*` 維持公開。
- **已完成：Rank Up 階級晉升**：
  - **晉升流程**：功績達到下一階級門檻後，工作人員在公會櫃台送出申請，由 `ADMIN` 或勾選「公會管理員」的工作人員核准或退回；有審核權限的人可在櫃台一步完成。一次升一階，功績不扣除，同一位冒險者只能有一筆待審申請，退回後可立即重新申請。
  - **晉升儀式**：核准時公會大螢幕播放晉升演出與新解鎖的商品；在管理後台核准的，於冒險者下次到公會掃卡時播放一次。
  - **管理後台**：`/admin/promotions` 查詢與審核申請，`/admin/staff` 設定誰是公會管理員。
  - **階級限制**：接取委託時檢查 `requiredRankId`，階級不足回傳 `409 RANK_REQUIRED`。
- **已完成：任務與獎勵管理後台**：
  - **任務管理 `/admin/quests`**：新增、編輯與開關公會委託（目標 Boss、擊敗次數、金幣與功績報酬、階級限制）；儲存後公會大螢幕的告示板立即更新。關閉接取後，已接取的冒險者仍可完成並領獎。
  - **獎勵設定 `/admin/rewards`**：設定每個敵人的 HP、攻擊力，以及擊敗後發放的金幣與功績，從下一場戰鬥開始生效。
  - **Seed 不覆蓋任務**：既有任務不再於 API 啟動時被重設。
- **已完成：自訂任務（現場確認）**：
  - **完成方式**：任務可設為「擊敗 Boss」（系統自動判斷）或「工作人員現場確認」，適合尋寶、解謎、拍照等活動。冒險者回公會刷卡後，工作人員按「確認完成並發放報酬」，一步完成並記錄確認人。
  - **確認方式**：管理員可寫下如何確認（例如通關密語），只有工作人員手機與後台看得到，不會出現在公開 API 或大螢幕。
  - **完成次數上限**：每項任務可設定每人可完成次數，留空表示不限；達到上限時回傳 `409 QUEST_LIMIT_REACHED`。
  - **放棄任務**：工作人員可替冒險者放棄尚未完成的任務，放棄不計入完成次數。
  - **大螢幕換頁**：委託較多時，公會大螢幕每 8 秒自動換頁。
- **已完成：卡片網址格式**：
  - NFC 與 QR Code 內容改為一般網址：冒險者卡 `https://<網域>/c/player/<憑證>`、行動卡 `https://<網域>/c/action/<卡片值>`。iPhone 與 Android 都能開啟；手機直接開啟時只顯示卡片說明，遊戲中的掃描仍在各崗位進行。
  - 卡片只在自己的網站有效，正式與測試環境的卡片不會混用。舊的 `adventure://` 卡片仍可掃描。
- **已完成：冒險者登記與製卡**：
  - **一步登記**：`/admin/adventurers` 只要輸入稱號，就會同時建立帳號、冒險者檔案與一張卡，接著直接製卡。自動建立的帳號沒有可用的密碼，冒險者以卡片識別身分。
  - **製卡**：列印信用卡大小的 QR Code 卡片（冒險者卡另印卡號，供讀不到卡時手動輸入），或用 Android 手機的 Chrome 把同一個網址寫入 NFC 卡片／貼紙；`/admin/credentials` 可為既有的冒險者卡與行動卡製卡，也可整批列印。尚未設定 `CARD_BASE_URL` 時會提醒不要大量製卡。
  - **卡片識別碼保護**：查詢冒險者與憑證需以 `STAFF` 或 `ADMIN` 登入，公開的即時事件也不再包含識別碼。
- **已完成：帳號管理與卡片掛失**：
  - **卡片掛失**：`/admin/credentials` 可停用遺失的卡，並直接補發新卡；冒險者的進度不受影響，找到的舊卡可恢復使用。停用的卡在各崗位都會被拒絕。
  - **重設密碼**：`/admin/staff` 可重設工作人員密碼，重設後該帳號在所有裝置上都要重新登入。
  - **管理員密碼**：管理員可由後台右上角的鑰匙圖示更改自己的密碼，需先輸入目前的密碼；更改後其他裝置都要重新登入。
- **已完成：商店商品後台**：
  - **商品管理 `/admin/shop`**：新增、編輯與上下架武器和防具（能力、價格、階級限制、圖示、排列順序）；儲存後商店大螢幕與店員手機立即更新。下架後不能再購買，已擁有的冒險者仍可使用。
  - **Seed 不覆蓋商品**：既有商品不再於 API 啟動時被重設。
- **已完成：排行榜大螢幕**：
  - **排行榜 `/display/leaderboard-01`**：依累計功績顯示前十名冒險者（前三名以像素角色站上石台），同功績並列同名次，尚無功績者不列入；獲得功績或晉升後立即更新。
  - **總控台切換**：`/staff` 新增「排行榜」崗位，選擇後 `/display` 同步顯示排行榜，手機顯示相同名單。
- **已完成：獎勵兌換所**：
  - **現場兌換**：`/staff` 新增「兌換所」崗位，工作人員刷冒險者卡、選獎品、確認後當場交出。兌換扣金幣、不扣功績；扣款、庫存與紀錄同時成立，重複送出只算一次。
  - **兌換限制**：每種獎品可設庫存、每人上限與最低階級；手機與大螢幕都會顯示不能兌換的原因。
  - **大螢幕 `/display/prize-01`**：待機時顯示獎品、所需金幣與剩餘數量，刷卡後同步手機的選擇並播放兌換成功畫面。
  - **獎品管理 `/admin/prizes`**：新增、編輯、開關獎品與調整庫存；查詢兌換紀錄，取消時退回當時支付的金幣並加回庫存。
  - **冒險者頁面 `/user/rewards`**：查看獎品與自己的兌換紀錄。
- **上線前安全加強**：
  - **登入金鑰檢查**：未開啟測試資料時，`JWT_SECRET` 未設定、沿用範例值或少於 32 個字元，API 會拒絕啟動。
  - **限制連續猜密碼**：同一來源對同一帳號 15 分鐘內錯 10 次，或同一來源合計錯 100 次，會暫時無法登入。
  - **帳號查詢**：`GET /api/v1/users/:id` 僅限 `ADMIN`。
- **已完成：像素 RPG 風格**：所有大螢幕 (`/display`、`/display/*`)、狀態終端 `/status` 與冒險者手機頁面 (`/user` 及其子頁) 皆為像素 RPG 風格；`/admin`、`/staff`、`/guild`、`/actor/*` 等工作畫面維持原樣。
- **已完成：晉升 Boss 戰**：
  - **晉升考核**：功績達標後，先在 `/staff` 的 Boss 崗位於回合上限內擊敗「公會考核官」，才能到公會櫃台申請晉升；核准方式與晉升儀式不變。HP 歸零或回合用完都算沒通過，可立即再挑戰，不扣任何東西；考核不發金幣與功績。
  - **通過紀錄**：每個階級各自考核。通過後一直有效，申請被退回也不用重打；考核功能上線前已送出的申請照舊審核。
  - **免考核**：公會管理員與 `ADMIN` 可在公會櫃台填寫原因後直接晉升，原因會留在 `/admin/promotions`。
  - **難度設定**：`/admin/ranks` 可調整各階級的考核官 HP、回合上限，或關閉考核。預設 8 回合，HP 為 E 150、D 250、C 300、B 350、A 400、S 500。
- **已完成：金幣帳本**：
  - **每筆增減都有紀錄**：打贏 Boss、任務獎勵、商店購買、兌換獎品、取消兌換與手動調整，都會記下數量、餘額、原因與經手人；餘額與帳本在同一筆交易更新，同一個來源只會入帳一次，餘額不會低於 0。
  - **金幣紀錄與手動調整**：`/admin/adventurers` 的冒險者詳細檔案顯示最近 200 筆紀錄；`ADMIN` 可填寫原因後增減金幣。
  - **金幣對帳**：`/admin/adventurers` 可列出餘額與帳本合計不符的冒險者，正常時應為零位。
- **已完成：戰鬥儲存與防止重複送出**：
  - **每回合都存進資料庫**：一般戰鬥與晉升考核的 HP、回合數、裝備與等級快照，每回合先存檔再更新大螢幕。API 重啟或手機重新整理後，Boss 崗位會顯示沒打完的戰鬥，可以「繼續」或「放棄」；放棄不發獎勵，也不扣任何東西。蓄力中的元素卡不保留，請再刷一次。每個崗位同時只有一場戰鬥。
  - **最後一擊與獎勵一起入帳**：HP、金幣、功績與任務進度（考核則是通過紀錄）在同一筆交易寫入。存檔失敗時這一擊不算，大螢幕不播放，按「重試」即可。
  - **防止重複送出**：開戰、攻擊與刷卡都帶編號。手機 5 秒沒收到回應會用同一個編號自動重送，最多 2 次，之後顯示「網路不穩，請重試」；伺服器對同一個編號只算一次，並回傳原本的結果。
  - **資料庫中斷**：各崗位顯示「系統暫時無法使用」，不能開戰；資料庫恢復後 API 會自動重新連線。
- **已完成：大螢幕同步**：
  - **連上就顯示現況**：大螢幕每次連線都先收到目前崗位與進行中的戰鬥，整個取代舊畫面，不補播音效與動畫，之後的事件只播放一次。
  - **斷線自動重連**：伺服器每 10 秒送一次心跳；25 秒沒收到任何訊息就主動重連，並顯示「重新連線中」。只用 WebSocket，已移除 SSE 備援。
  - **重啟後接續**：目前崗位存進資料庫。API 重啟、斷線或重新整理後，Boss 戰、晉升考核與練功回到打到一半的畫面；商店、公會、狀態與兌換所回到待機，請再刷一次卡。
- **已完成：練功**：
  - **打木人**：`/staff` 新增「練功」崗位，工作人員刷冒險者卡後按「開始練功」。冒險者用行動卡或按鈕打 5 回合，木人不會反擊，也不會輸；技能規則與 Boss 戰相同。
  - **大螢幕 `/display/training-01`**：顯示剩餘回合、總傷害與最高一擊，結束時顯示成績與獎勵。
  - **獎勵**：完成一次得 10 金幣與 5 功績，每人每天（台灣時間）前 3 次有獎勵，之後仍可練習但沒有獎勵。練功不計入討伐任務。
  - **設定**：`/admin/rewards` 可調整回合數、獎勵與每天有獎勵的次數。
- **已完成：寶箱**：
  - **取得**：第一次打贏 Boss 必定掉寶箱，之後每次 30%，連續 3 次沒掉則下一次必掉；委託也可附贈寶箱。練功與晉升考核不掉寶箱，寶箱也不能用金幣購買。
  - **開箱**：工作人員在勝利畫面按「打開寶箱」，大螢幕播放開箱；沒開的寶箱會保留，下次在公會刷卡時再開。
  - **內容**：秘技 30%、裝備 30%、50 金幣 40%。只會開出還沒有的秘技與裝備，收集齊後改給金幣。
  - **秘技**：烈焰爆（火＋火）、水之盾（水＋水）、疾風步（風＋風）只能從寶箱學會；`/status` 會顯示學會了哪些。
  - **設定**：`/admin/rewards` 調整機率與金幣，`/admin/quests` 設定附贈寶箱，`/admin/shop` 設定哪些裝備會開出（下架的裝備可作為寶箱限定）。
- **已完成：迷宮地城（現場據點）**：
  - **場地就是地圖**：`/admin/mazes` 建立迷宮與地點，每個地點有一個事件：故事、小寶箱、小怪或王。工作人員在 `/staff/maze` 選擇手機所在的地點，掃冒險者卡就算抵達；不需要大螢幕，多支手機可以同時在不同地點進行。
  - **挑戰王**：其他地點都完成後才能挑戰（可關閉）。輸了會補滿 HP 再挑戰，完成過的地點不會消失。
  - **獎勵**：每人每天（台灣時間）第一次走有獎勵，次數可調整，之後可以再玩但沒有獎勵。打贏王另外得到一個寶箱。
  - **敵人**：史萊姆（HP 60、攻擊力 6、10 金幣）與地城之王（HP 220、攻擊力 15、120 金幣與 20 功績）只在迷宮出現。
- **已完成：迷宮地城（螢幕走位）**：
  - **大螢幕就是地圖**：坐著玩時，在 `/admin/mazes` 把走法設為「螢幕走位」並從三張固定地圖選一張，地點會照順序放到地圖上。工作人員在總控台的「迷宮」崗位（`maze-01`）掃卡，用手機的方向鍵移動，一次走到下一個路口、撞到東西或牆為止。
  - **探索**：沒走過的地方是暗的，只看得到王的房間在哪裡。碰到寶箱會切到開箱畫面，碰到敵人切到戰鬥畫面，結束後回到地圖原本的位置；打贏王就通關，並顯示本次收穫。
  - **HP**：預設會帶到下一場戰鬥，打輸才補滿（可關閉）。
  - **進度**：每一步都會儲存，斷線、重新整理或換人玩之後，當天刷卡就從原地繼續。同一時間一位冒險者、一台大螢幕。
- **已完成：迷宮奇遇**：
  - **「？」地點**：迷宮的地點事件可以選「奇遇」，每一趟從管理員勾選的內容抽一個，約 30 秒，抽到後不會變。目前有「三個箱子」（三選一）、「勇者動作」（照題目做動作，可換一題）、「史萊姆猜拳」（平手再猜一次）與「元素謎題」（按圖示或刷元素卡，可以答兩次）。
  - **獎勵**：每個人拿到的金幣都一樣（建議 15），玩得好另外得到勇者祝福：這一趟的下一場戰鬥，敵人一開始少 20 HP。工作人員可以跳過，金幣照給。
  - **兩種走法都能玩**：現場據點顯示在工作人員手機上，螢幕走位顯示在大螢幕的地圖上。
- **下一步候選**：
  - 實機測試與正式網域設定。

---

## Technical Stack

| 層級 | 技術選型 | 說明 |
| :--- | :--- | :--- |
| **Gateway / Proxy**| Nginx 1.27 (Alpine) | 單一入口（Port 443 HTTPS、Port 80 HTTP 重導向），終止 TLS 並分流 `/` (Web) 與 `/api` / `/ws` (API & WebSocket)，提供 PWA Secure Context |
| **Frontend** | React 19, TypeScript, Vite, MUI, PWA | 單一前端應用程式，採用 MUI 作為唯一元件庫，支援行動優先響應式設計、桌面瀏覽器與 PWA 安裝 |
| **Backend** | NestJS, TypeScript | Modular Monolith 架構，提供 `/api/v1` REST API |
| **Database** | PostgreSQL 16 | 執行於 Docker Compose，單一資料庫實例 |
| **ORM** | Prisma | 內建於 API 應用程式內 (`apps/api/prisma`)，非獨立容器 |
| **Auth** | JWT & Passport & bcryptjs | 輕量化 Token 認證與角色權限守衛（RolesGuard） |
| **Package Manager** | `pnpm` Workspaces | 依賴管理使用 `pnpm`，依賴鎖定檔僅使用 `pnpm-lock.yaml` |
| **Runtime & Compose**| Docker & Docker Compose | 本地整合環境運行基準，以 Nginx 為外部入口統一編排 |

---

## Architecture & Authentication (Phase 3)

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

### 1. 角色定義與映射 (Role Mapping)
- `Role.USER` = **冒險者 (Adventurer)**：登入後導向 `/user` 儀表板，檢視稱號、目前階級、公會功績與資格證狀態。
- `Role.STAFF` = **工作人員 (World Staff)**：登入後導向 `/staff` 總控台，以手機扮演公會櫃台、商店店員、Boss 看守者與狀態查詢；不能進入 `/admin` 與 `/user`。
- `Role.ADMIN` = **公會管理者 (Guild Administrator)**：登入後導向 `/admin` 控制台，檢視公會總覽、冒險者名冊、階級體系與憑證發行狀態；也可使用 `/staff` 與工作人員頁面。
- 後端角色名稱嚴格保持 `USER`、`STAFF` 與 `ADMIN`，遊戲主題故事標籤僅於前端 UI 層呈現。

### 2. 身分驗證流程 (Authentication Flow)
1. 前端向 `POST /api/v1/auth/login` 提交帳號密碼。
2. 後端透過 `bcryptjs` 驗證 `passwordHash`，成功則簽發 JWT accessToken。同一來源位址對同一帳號 15 分鐘內錯 10 次，或同一來源合計錯 100 次，回傳 `429 TOO_MANY_LOGIN_ATTEMPTS`；登入成功的次數不計。更改密碼時輸入的目前密碼也適用。紀錄存在 API 記憶體中，重新啟動即清除。
3. 取得 Token 後儲存於瀏覽器，後續請求透過 HTTP Header `Authorization: Bearer <accessToken>` 攜帶。
4. 前端透過 `GET /api/v1/auth/me` 取得當前使用者角色與完整冒險者檔案。

### 3. 安全性與權限保護 (Authorization & Protection)
- **後端防護**：管理員專用 API（如 `GET /api/v1/admin/summary`）受 `RolesGuard` 與 `@Roles(Role.ADMIN)` 保護；`USER` 請求將直接遭到拒絕並回傳 `403 Forbidden`。
- **管理類寫入端點**：`POST /api/v1/users`、`POST /api/v1/adventurers`、`POST /api/v1/credentials` 與帳號查詢 `GET /api/v1/users/:id` 同樣僅限 `ADMIN`（未帶 Token 回傳 `401`，`USER` 回傳 `403`）。`POST /api/v1/users` 不接受用戶端指定 `role`，新建帳號一律為 `USER`；工作人員帳號由 `POST /api/v1/users/staff` 建立（一律為 `STAFF`，密碼至少 8 個字元），名單以 `GET /api/v1/users/staff` 查詢，「公會管理員」權限以 `PATCH /api/v1/users/staff/:id` 開關（`isGuildManager`，立即生效），三者同樣僅限 `ADMIN`。
- **任務與獎勵設定端點**：`GET /api/v1/admin/quests`、`POST /api/v1/quests`、`PUT /api/v1/quests/:id`、`PATCH /api/v1/bosses/:id`、`/api/v1/admin/mazes`（`GET`、`GET /maps`、`POST`、`PUT /:id`、`DELETE /:id`）、`PUT /api/v1/training/settings`、`/api/v1/admin/chest-settings`（`GET`、`PUT`）與 `/api/v1/admin/shops/:shopId/items`（`GET`、`POST`、`PUT /:itemId`）僅限 `ADMIN`。
- **獎品與兌換紀錄端點**：`/api/v1/admin/prizes` 與 `/api/v1/admin/prize-redemptions` 僅限 `ADMIN`；`GET /api/v1/prizes/redemptions/mine` 需登入，只回傳自己的紀錄。
- **金幣帳本端點**：`/api/v1/admin/adventurers/:id/gold` 與 `/api/v1/admin/gold-audit` 僅限 `ADMIN`。
- **晉升審核端點**：`POST /api/v1/promotions` 送出申請僅限 `STAFF` 或 `ADMIN`；核准與退回（`/:id/approve`、`/:id/reject`）僅限 `ADMIN` 或 `isGuildManager` 的 `STAFF`，其他工作人員回傳 `403 GUILD_MANAGER_REQUIRED`；`GET /api/v1/promotions` 僅限 `ADMIN`，`GET /api/v1/promotions/mine` 需登入，只回傳自己的晉升進度。需要考核而未通過時回傳 `409 EXAM_REQUIRED`；免考核（`examWaiverReason`）需有審核權限。考核難度 `PATCH /api/v1/ranks/:id/exam` 僅限 `ADMIN`。
- **世界節點寫入端點**：會改變遊戲狀態的端點僅限 `STAFF` 或 `ADMIN`（`@StaffOnly()`；未帶 Token 回傳 `401`，`USER` 回傳 `403`）：`POST /battles/scan`、`POST /battles`、`POST /battles/exam`、`POST /battles/training`、`POST /battles/maze`、`POST /mazes/places/:id/arrive`、`POST /mazes/:id/enter`、`POST /mazes/walk/move`、`POST /mazes/walk/leave`、`POST /mazes/visits/:id/open-chest`、`POST /mazes/visits/:id/surprise`、`POST /mazes/visits/:id/another-task`、`POST /battles/:id/attack`、`POST /battles/:id/cards`、`POST /battles/:id/abandon`、`POST /shops/:shopId/scan`、`POST /shops/:shopId/purchases`、`POST /guild/scan`、`POST /player-quests`、`POST /player-quests/:id/claim`、`POST /player-quests/:id/confirm`、`POST /player-quests/:id/abandon`、`POST /players/:playerId/equipment`、`DELETE /players/:playerId/equipment/:slot`、`POST /shops/:shopId/preview`、`POST /prizes/scan`、`POST /prizes/preview`、`POST /prizes/redemptions`、`PUT /stage`、`POST /stage/clear`。`POST /status/scan`、`GET` 查詢端點（`GET /battles/active`、`GET /mazes` 與 `GET /mazes/walk` 除外，僅限 `STAFF`、`ADMIN`）與即時事件維持公開。
- **請求驗證**：API 啟用全域 `ValidationPipe`（`whitelist` + `forbidNonWhitelisted` + `transform`），所有 Request Body DTO 以 `class-validator` 宣告規則；缺漏必填欄位或夾帶未宣告欄位一律回傳 `400 Bad Request`。
- **前端路由守衛**：
  - 未登入使用者訪問 `/user`、`/admin`、`/staff`、`/guild` 或 `/actor/*` 自動跳轉至 `/login`；工作人員頁面會帶上 `?next=`，登入後回到原頁。
  - 各角色只能進入自己的頁面：`USER` 無法進入 `/admin` 與工作人員頁面，`STAFF` 無法進入 `/admin` 與 `/user`，違反時重導向回角色首頁。
  - 已登入使用者訪問 `/login` 或根路徑 `/` 自動轉向其對應的角色首頁（`/user`、`/staff` 或 `/admin`）。
  - `/status` 與所有 `/display/*` 不需登入。

---

## Web Layouts & Shared UI Foundation

| 路由路徑 | 存取權限 | 頁面功能與規格說明 |
| :--- | :--- | :--- |
| `/login` | 公開 | 公會身分驗證登入表單，附開發測試帳號一鍵代入按鈕（僅開發與示範環境） |
| `/user` | `USER` | 行動優先冒險者首頁（像素 RPG 風格）：名稱、階級、目前功績與晉升進度、選單、裝備與背包（唯讀）、公會公告、冒險者證；回到此頁時重新讀取功績與階級 |
| `/user/profile` | `USER` | 冒險者個人詳細檔案：帳號 ID、階級詳細門檻、綁定憑證清單與登出功能 |
| `/user/quests` | `USER` | 公會委託告示欄（唯讀）：讀取 `GET /api/v1/quests` 顯示任務與金幣／功績報酬，並提示前往 `/guild` 掃卡接取與領獎 |
| `/user/rewards` | `USER` | 公會獎勵兌換所：可用金幣兌換的獎品與自己的兌換紀錄（現場兌換） |
| `/admin` | `ADMIN` | 公會管理控制台：總覽數據卡片、冒險者名冊、階級門檻清單、憑證管理、工作人員、任務管理、迷宮地城、晉升審核與獎勵設定 |
| `/c/player/:value`、`/c/action/:value` | 公開 | **卡片網址**：手機直接開啟 NFC 或 QR 卡片時顯示的說明頁，不讀取冒險者資料 |
| `/status` | 公開 / 現場 | **冒險者狀態終端 (Status Terminal)**：給小朋友自助刷 ID 卡的平板／大螢幕畫面，待機時顯示各等級解鎖的技能，顯示等級徽章、升級進度、技能卡牆（已學會／未解鎖），升級後播放 LEVEL UP 演出；20 秒無操作回到待機 |
| `/staff` | `STAFF`、`ADMIN` | **工作人員總控台 (Staff Console)**：一支手機扮演所有崗位，上方崗位切換列（公會、商店、練功、Boss、狀態、排行榜、兌換所），切換時大螢幕 `/display` 同步切換；各崗位保留畫面狀態（進行中的 Boss 戰不中斷），開發與示範環境有測試卡按鈕，兼作統一測試入口 |
| `/staff/maze` | `STAFF`、`ADMIN` | **迷宮據點**：選擇手機所在的地點，掃冒險者卡抵達，再顯示故事、打開小寶箱或戰鬥；不影響總控台的崗位與大螢幕 |
| `/guild` | `STAFF`、`ADMIN` | **公會實體終端機 (Guild Terminal)**：平板/Kiosk 終端，QR 或 NFC 掃卡、檢視冒險者狀態、接取委託、任務完成領獎結算、階級晉升申請與審核、裝備與卸下裝備 |
| `/actor/boss` | `STAFF`、`ADMIN` | **世界角色終端 (World Actor)**：Boss 操偶師專用，手機單手操作，相機或 NFC 掃卡辨識、發起戰鬥或晉升考核；可切換按鈕攻擊或行動卡攻擊（相機連續掃描、Web NFC、手動卡片） |
| `/actor/shop/:shopId` | `STAFF`、`ADMIN` | **商店店主終端 (World Actor)**：店主手機以 QR 或 NFC 掃卡（預設 `shop-01`），顯示可購清單與鎖定原因、確認購買並可立即裝備 |
| `/display` | 公開 / 現場 | **跟隨模式大螢幕 (Follow Display)**：依 `/staff` 目前崗位切換為公會、商店、練功場、Boss、狀態查詢、排行榜或兌換所大畫面；未選崗位時顯示「冒險者世界」待機畫面 |
| `/display/guild-*` | 公開 / 現場 | **公會呈現終端 (Display Node)**：如 `/display/guild-01`，閒置顯示委託告示板；刷卡後同步櫃台手機的冒險者狀態、裝備與委託（可接取、進行中進度、可領獎）；接任務、完成委託與升級演出；換卡時回到告示板 |
| `/display/status-*` | 公開 / 現場 | **狀態查詢呈現終端 (Display Node)**：如 `/display/status-01`，閒置時顯示各等級功績門檻與解鎖技能，刷卡後顯示該節點刷卡結果的等級、技能卡牆與 LEVEL UP 演出 |
| `/display/shop-*` | 公開 / 現場 | **商店呈現終端 (Display Node)**：如 `/display/shop-01`，閒置時顯示完整商品一覽（價格、數值、階級需求），讓冒險者先挑選；刷卡後顯示金幣與該冒險者的商品陳列（含鎖定原因），店員點選商品時同步放大；購得裝備動效與裝備變更提示；下一位時回到商品一覽 |
| `/display/leaderboard-*` | 公開 / 現場 | **排行榜呈現終端 (Display Node)**：如 `/display/leaderboard-01`，依累計功績顯示前十名冒險者的名稱、階級、等級與功績，即時更新 |
| `/display/prize-*` | 公開 / 現場 | **兌換所呈現終端 (Display Node)**：如 `/display/prize-01`，閒置時顯示獎品、所需金幣與剩餘數量；刷卡後顯示該冒險者可兌換的獎品，並播放兌換成功畫面 |
| `/display/maze-01` | 公開 / 現場 | **迷宮呈現終端 (Display Node)**：顯示冒險者走過的地圖、HP 與本次收穫；開箱與戰鬥時切換畫面，結束後回到地圖 |
| `/display/training-*` | 公開 / 現場 | **練功場呈現終端 (Display Node)**：如 `/display/training-01`，閒置時顯示練功規則、獎勵與行動卡技能組合表；練功時顯示剩餘回合、總傷害與最高一擊，結束時顯示成績與獎勵 |
| `/display/:displayId` | 公開 / 現場 | **世界呈現終端 (Display Node)**：以路徑中的 `displayId`（預設情境為 `boss-01`）訂閱即時事件；上列以外的路徑皆渲染 Boss Display。閒置時顯示 Boss 數值與行動卡技能組合表；戰鬥時冒險者與黑騎士對峙，WebSocket 即時血條動畫、受擊數字、行動卡組合倒數、勝利演出 |

### 前端 UI 架構基礎 (MUI Shared Design Foundation)

1. **單一元件庫規範**：使用 MUI (`@mui/material`, `@mui/icons-material`, `@emotion/react`, `@emotion/styled`) 作為唯一 UI 元件庫，嚴格禁止混用其他元件庫（如 Ant Design、Chakra UI、Tailwind UI）。
2. **共用主題系統 (`src/theme/`)**：
   - 核心定義包含調色盤 (`palette.ts`)、字型排版 (`typography.ts`)、圓角形狀 (`shape`)、間距系統 (`spacing`) 與斷點 (`breakpoints`)。
   - 提供 `createAppTheme()` 工廠函式，保有後續擴充不同故事主題的能力，但底層後端/領域邏輯嚴格保持獨立。
   - 全域進入點以 `ThemeProvider` 與 `CssBaseline` 包覆。
3. **共享版面原語 (`src/components/common/`)**：
   - `PageContainer`：行動優先響應式頁面容器。
   - `PageHeader`：統一標題、副標題、Badge 與操作區塊。
   - `LoadingState`：統一載入中提示狀態。
   - `EmptyState`：無資料或清單為空的提示狀態。
   - `ErrorState`：錯誤提示與重試操作。
4. **冒險者專用元件與行動優先體驗 (`src/components/adventurer/` & `UserLayout`)**：
   - `UserLayout`：頂部 `AppBar`（品牌、桌面導覽與使用者摘要）＋ 中間捲動內容 ＋ 行動裝置固定底部導覽 `BottomNavigation`（首頁、任務、獎勵、檔案）。
   - `RankBadge`：完全資料驅動的階級標記，無硬編碼升階條件。
   - `CredentialStatusCard`：明確呈現資格證登記狀態（QR Code、NFC、RFID）與啟用/未綁定狀態。
5. **管理員專用元件與高效率管理介面 (`src/components/admin/` & `AdminLayout`)**：
   - `AdminLayout`：頂部 `AppBar` 搭配側邊欄 `Drawer`（桌面常駐 240px 導覽，行動端自動摺疊為漢堡選單抽屜），主內容區自動配合位移。
   - `AdminDashboard`：公會真實營運指標（冒險者數、階級數、已發行憑證數與系統帳號數）。
   - `AdminAdventurersView`：冒險者名冊管理，採用標準 MUI Table 排版，支援冒險者詳細資料彈窗，並可一步登記新冒險者與製卡；也可查詢與調整金幣、執行金幣對帳。
   - `AdminRanksView`：完全依據資料庫配置之階級順位、代碼與晉升功績門檻清單，並可調整各階級的晉升考核。
   - `AdminCredentialsView`：通用憑證抽象管理，支援 QR Code、RFID、NFC 等不同載體登記與狀態管理，不綁定單一硬體技術。
   - `AdminStaffView`：工作人員帳號名單、建立與公會管理員權限（`/admin/staff`）。
   - `AdminPromotionsView`：晉升申請查詢、核准與退回（`/admin/promotions`）。
   - `AdminQuestsView`：公會委託的新增、編輯與開關（`/admin/quests`）。
   - `AdminShopView`：商店商品的新增、編輯與上下架（`/admin/shop`）。
   - `AdminPrizesView`：獎品與庫存管理、兌換紀錄查詢與取消（`/admin/prizes`）。
   - `AdminMazesView`：迷宮與地點的新增、編輯、開關與刪除（`/admin/mazes`）。
   - `AdminRewardsView`：敵人強度與獎勵設定（`/admin/rewards`）。
6. **體驗版面隔離與主題一致性 (`src/layouts/`)**：
   - `UserLayout`：專屬冒險者消費端遊戲化體驗，支援行動優先觸控與底部導覽。
   - `AdminLayout`：專屬公會管理員管理效率體驗，具備側邊抽屜導覽與管理表格。
   - 兩者完全共用同一套 MUI Theme 基礎（Tokens、Palette、Typography、Breakpoints），確保系統一致且不引入第二套 UI 框架。
7. **本機通用即時視覺回饋架構 (`src/types/feedback.ts` & `src/components/feedback/`)**：
   - **回饋資料模型 (`FeedbackEvent`)**：建立極簡泛用之介面與常數，供操作發起裝置在 API 成功後立即呈現視覺動畫反饋。
8. **公會羊皮紙視覺風格 (Guild Parchment Style - Light Theme)**：
   - **明亮暖調羊皮紙調色盤**：全域採用明亮溫暖的淺色羊皮紙基底（頁面背景 `#f8f4eb` 暖象牙米色、卡片紙張面 `#fffdf9` 溫潤乳白），告別冷硬黑暗儀表板與企業冷灰，呈現白天陽光明媚、熱血洋溢的冒險者公會大廳。
   - **核心品牌色彩**：主色選用冒險深赤紅（Primary `#be123c`）、輔色為公會榮譽琥珀金（Secondary `#b45309`）、點綴火炬橘（`#c2410c`）與公會御用皇家藍（Info `#1d4ed8`），文字採用深烘焙暖木炭棕（`#2d241e`），於羊皮紙底色上具備絕佳對比度與易讀性。
   - **公會意象與紙張層次 (Parchment & Guild Metaphor)**：
     - **公會告示欄 (Guild Notice Board)**：任務卡片採羊皮紙微浮雕邊框（`#e5dcc7`）與溫暖陰影，搭配金紅流光獎勵標記。
     - **公會印章徽章 (RankBadge)**：以金紅印記封蠟與獎章為概念，結合白文字與深色邊框，純資料庫驅動。
     - **冒險者資格證 (Adventurer License)**：將實體／數位憑證卡片打造為專屬冒險執照內嵌單據，維持 generic 抽象。
   - **排版字級與觸控保證**：維持大字號清晰排版（h1 2.5rem、body1 1.0625rem），確保行動端觸控區域 >= 44px（主按鈕 48px），嚴防文字折行破版或水平捲動。
   - **管理後台結構性**：管理端共享相同明亮羊皮紙基調（公會行事處風格），但保持嚴謹高密度資料表格與表單佈局。
   - **遊戲化覆蓋層元件 (`GameFeedbackOverlay`)**：提供置中／全螢幕遊戲式彈窗（非傳統純 Snackbar），針對行動優先與 PWA 觸控體驗特別強化。
   - **首發任務完成動效 (`quest-complete`)**：以純 CSS Keyframes 與原生瀏覽器轉場打造輕量級階段式時序（遮罩與卡片淡入 -> 核心徽章彈跳放大 -> 標題滑入 -> 訊息淡入 -> 功績獎勵數值彈出 -> 操作按鈕就緒），支援手動按鈕/點擊遮罩關閉及預設 4.5 秒自動關閉。
   - **API 成功確認與回饋觸發流程 (Phase 4)**（原由 `/user/quests` 觸發；該端點移除後目前沒有頁面使用，以下為保留之設計規範）：
     - 使用者操作 ──► API 請求 ──► 後端驗證 ──► 資料庫交易更新 ──► API 成功回應 ──► 前端轉換為 `FeedbackEvent` ──► 播放動畫。
     - **失敗處置**：若 API 回應失敗（4xx/5xx）或網路中斷，**嚴格禁止播放成功動畫**，直接於介面呈現標準錯誤警示（Error Alert UI）。
     - **前後端領域邊界隔離**：後端僅回傳客觀領域事實（`success`, `quest`, `questCompletion`, `meritGranted`），嚴格禁止後端深度耦合 CSS 類別名、動畫名稱或前端元件名稱；前端透過 `questCompletionToFeedbackEvent` 轉換器決定視覺呈現。
9. **像素 RPG 視覺風格 (`src/components/pixel/`)**：
   - 用於所有大螢幕、`/status` 狀態終端、`/user` 各頁與 `UserLayout` 的上下導覽列；工作人員與管理員的畫面仍為羊皮紙風格。
   - **共用元件**：大螢幕以 `PixelScreen` 為外框（天空中的標題、視窗、地面上的提示與斷線訊息，長度單位為 `--px`）；`/user` 子頁以 `adventurer/AdventurerPage` 為外框。`PixelBar` 為血條與進度條，`PixelIcon` 將 emoji 圖示轉為 16 x 16 點陣。
   - **點陣字型**：Fusion Pixel 12px（`@fontsource/fusion-pixel-12px-proportional-tc`，SIL OFL 授權，隨前端自行提供）。字級使用 12 的倍數，手機最小 24px。
   - **場景與角色**：`art.ts` 以程式在低解析度 Canvas 繪製後放大，不使用圖檔；角色衣服的顏色代表階級。
   - **視窗**：`.pixel-window` 為深藍底白框。
   - **無障礙性支援 (`prefers-reduced-motion`)**：
     - 完整支援系統減弱動效設定，當使用者偏好 reduced motion 時，停用強烈縮放與彈跳位移，改以平緩淡入淡出呈現，避免眩暈不適。
     - 不單純依賴顏色傳遞成功狀態，結合語意圖示、清楚標題與「+50 公會功績」數值標籤確保資訊可讀性。
   - **獎勵領域概念可擴充性 (Reward Extensibility)**：
     - `Reward` 模型保持通用領域物件（包含虛擬道具、實體獎勵、裝置動作等），不將獎勵直接等同於動畫；動畫僅為視覺呈現手法之一。
   - **未來跨裝置即時事件擴充點 (Future Event Architecture)**：
     - 前端視覺回饋層僅依賴 `FeedbackEvent` 資料合約，與事件發起來源解耦。未來新增 WebSocket 等即時通訊管線時，只需將即時事件同樣轉換為 `FeedbackEvent` 即可直接驅動元件，無需重寫遊戲領域邏輯。
     - **後續已實作之即時能力**：Boss Vertical Slice 已加入 `EventsModule`（WebSocket `/ws`），並由 `/display/:displayId` 大螢幕接收跨裝置事件；本機回饋層仍維持只依賴 `FeedbackEvent`。
     - **目前仍未引入之技術**：
       - ❌ Redis / MQTT / 外部 Event Broker（事件僅於單一 API 程序內廣播）
       - ❌ 微服務拆分

---


## MVP Game Domain Skeleton & Intended Flow (Phase 4)


Phase 4 完成了核心遊戲領域模型的資料庫與領域骨架。其後的 Boss、Guild + Quest 與 Shop + Equipment Vertical Slice 已在此骨架上加入 `PlayerQuest`、`Boss`、`Battle`、`Item`、`Shop`、`ShopItem`、`PlayerItem`、`Purchase` 與任務接取／領獎、商店購買、裝備與晉升審核（`PromotionRequest`）流程；獎勵派發（`Reward`）仍未實作。完整欄位請見 [docs/architecture/domain-model.md](docs/architecture/domain-model.md)。

### 1. 預期 MVP 完整遊戲與升遷循環 (Intended MVP Flow)

```text
冒險者 (Adventurer)
  └─► 憑證識別 (Credential: QR / RFID / NFC)
        └─► 接受階級對應任務 (Quest)
              └─► 提交任務完成紀錄 (Quest Completion)
                    └─► 寫入公會功績紀錄 (Guild Merit -> MeritLedger)
                          └─► 達成晉升門檻資格 (Promotion Eligibility)
                                └─► 提出晉升申請 (Promotion Request)
                                      └─► 公會管理員審查 (Admin Review)
                                            └─► 升格至下一階級 (Rank Up)
```

### 2. 核心領域骨架設計原則

| 實體模型 | 欄位與概念 | 設計原則與 MVP 約束 |
| :--- | :--- | :--- |
| **`Quest`** | `id`, `title`, `description`, `objectiveType`, `targetId`, `targetCount`, `staffNote`, `perPersonLimit`, `rewardGold`, `rewardMerit`, `rewardChest`, `requiredRankId`, `meritReward`（舊欄位）, `enabled` | 宣告式任務定義（`defeat_boss` 或 `staff_confirm`）。不建立複雜任務類型、遞迴、前置依賴、計時器、地圖或多人協同行為。 |
| **`QuestCompletion`** | `id`, `questId`, `adventurerId`, `status`, `completedAt`, `approvedAt`, `approvedBy` | 任務完成紀錄與審核狀態（`PENDING` / `APPROVED` / `REJECTED`），為管理員審核流程預留；目前的 Guild 任務流程改用 `PlayerQuest`，未寫入此表。 |
| **`MeritLedger`** | `id`, `adventurerId`, `amount`, `reason`, `sourceType`, `sourceId`, `createdAt` | **功績帳本模式**：每筆功績變動都寫入不可變帳本以供追溯與稽核；`AdventurerProfile.merit` 是同一交易內同步遞增的餘額快取，不是唯一資料來源。目前寫入來源為 `BATTLE_VICTORY`、`QUEST_REWARD` 與 `TRAINING`。 |
| **`GoldLedger`** | `id`, `adventurerId`, `amount`, `balanceAfter`, `sourceType`, `sourceId`, `note`, `operatorId`, `createdAt` | **金幣帳本**：每筆金幣增減一筆紀錄，只由 `GoldService` 寫入；`sourceType` 加 `sourceId` 唯一，同一個來源不會重複入帳。 |
| **`PromotionRequest`** | `id`, `adventurerId`, `fromRankId`, `toRankId`, `status`, `requestedBy`, `reviewedBy`, `reviewedAt`, `reviewNote`, `celebratedAt`, `examWaiverReason` | **嚴格禁止自動升階**：功績累積達標僅代表「具備晉升資格」，必須經由申請並由公會管理員審查核准後方能升階。 |
| **`Item` / `Shop` / `ShopItem`** | `Item`: `id`, `name`, `type` (`WEAPON` / `ARMOR`), `attack`, `defense`, `iconKey`；`ShopItem`: `shopId`, `itemId`, `price`, `requiredRankId`, `sortOrder` | 物品定義與商店上架分離：同一物品可在不同商店以不同價格與階級限制販售。目前僅有裝備類物品，無消耗品。 |
| **`Chest`** | `adventurerId`, `sourceType`, `sourceId`, `skillId`, `itemId`, `gold`, `openedAt`, `openedById` | 打開時才決定內容；`sourceType` 加 `sourceId` 唯一，同一次勝利或委託只給一個寶箱。學會的秘技就是開出秘技的寶箱紀錄。 |
| **`Maze` / `MazePlace` / `MazeRun` / `MazeVisit`** | `Maze`: `enabled`, `kingLast`, `rewardsPerDay`, `mode` (`ON_SITE` / `SCREEN`), `mapId`, `keepHp`；`MazePlace`: `event` (`STORY` / `CHEST` / `SURPRISE` / `ENEMY` / `KING`), `gold`, `surprises`, `bossId`；`MazeRun`: `paid`, `completedAt`, `hp`, `mapId`, `position`, `trail`, `shownAt`, `blessed`；`MazeVisit`: `doneAt`, `gold`, `surprise`, `draw`, `tries`, `blessed` | 迷宮定義與每個人的進度分開。每人每天從新的一趟開始，開始時就決定這趟有沒有獎勵；每趟的每個地點只有一筆抵達紀錄，所以不會重複給獎。 |
| **`PlayerItem` / `Purchase`** | `PlayerItem`: `playerId`, `itemId`, `equipped`；`Purchase`: `price`, `goldBefore`, `goldAfter`, `requestId` | 背包與裝備狀態合一（每種裝備最多持有一件，每個欄位最多一件 `equipped`）。`Purchase` 為金幣消費稽核紀錄，`requestId` 唯一以保證重送不重複扣款。 |
| **`ActionCard`** | `id`, `value`, `type` (`STRIKE` / `FIRE` / `WATER` / `WIND`), `label`, `enabled` | 場地共用的實體行動卡（回答「我要做什麼」），與身分用的 `Credential`（回答「我是誰」）分開。技能組合規則以程式常數定義，不建資料表。 |
| **`Reward`** | `id`, `name`, `description`, `type`, `config`, `enabled` | **可擴充獎勵骨架**：保留未來擴充各類型獎勵（`virtual_item`, `physical_reward`, `animation`, `device_action`, `custom`）之進入點。**本階段僅保留架構擴充點，未實作獎勵派發或動畫播放邏輯**。 |

### 3. 故事獨立性 (Story Independence)
後端核心模型與領域邏輯保持通用化（`Credential`, `Rank`, `Quest`, `Reward`），不將「冒險者公會」的故事文本或專有名詞深度硬編碼至後端業務邏輯中，以確保未來各類遊戲主題（如科幻、企業訓練、闖關活動）均可直接復用平台底層。

---

## Directory Overview

```text
adventure-platform/
├── .env.example                  # 環境變數範本
├── AGENTS.md                     # 開發規範與治理準則
├── README.md                     # 專案首頁與快速上手指南
├── compose.yaml                  # Docker Compose 服務定義 (nginx, web, api, postgres)
├── package.json                  # Root package 與 workspace scripts
├── pnpm-lock.yaml                # pnpm 依賴鎖定檔
├── pnpm-workspace.yaml           # pnpm workspace 配置
├── apps/
│   ├── api/                      # NestJS 後端 API (包含 Prisma ORM)
│   │   ├── Dockerfile
│   │   ├── prisma/
│   │   │   ├── migrations/       # Prisma 遷移記錄
│   │   │   ├── schema.prisma     # 核心領域與資料模型
│   │   │   └── seed.ts           # 階級與開發測試資料 Seed 腳本
│   │   └── src/
│   │       ├── action-cards/     # 行動卡查詢與解析模組
│   │       ├── admin/            # 管理員保護模組 (RolesGuard: ADMIN)
│   │       ├── adventurers/      # 冒險者個人檔案模組
│   │       ├── auth/             # JWT 認證、守衛與裝飾器模組
│   │       ├── credentials/      # 冒險者憑證模組 (QRCODE, RFID, NFC)
│   │       ├── bosses/           # 敵人模組 (Black Knight、史萊姆、地城之王)
│   │       ├── battles/          # 戰鬥連線、攻擊與行動卡技能組合權威結算模組
│   │       ├── events/           # 遊戲事件型別與發送中樞
│   │       ├── health/           # 健康檢查端點 GET /api/v1/health
│   │       ├── inventory/        # 冒險者背包、裝備與卸下、裝備數值計算模組
│   │       ├── leaderboard/      # 冒險者功績排行榜模組
│   │       ├── mazes/            # 迷宮、地點與冒險者進度模組
│   │       ├── prisma/           # PrismaService / PrismaModule
│   │       ├── gold/             # 金幣帳本、手動調整與對帳模組
│   │       ├── prizes/           # 獎品、金幣兌換與兌換紀錄模組
│   │       ├── promotions/       # 階級晉升申請、審核與晉升儀式模組
│   │       ├── quests/           # 任務查詢、接取、進度更新與報酬領取模組
│   │       ├── progression/      # 等級換算、技能解鎖與 /status 掃卡模組
│   │       ├── ranks/            # 階級模組 (F..S)
│   │       ├── screens/          # 即時 WebSocket Gateway `/ws`：目前畫面、事件推送與心跳
│   │       ├── shops/            # 商店目錄、掃卡可購清單與購買交易模組
│   │       ├── stage/            # 工作人員目前崗位 (存於資料庫) 與 stage.changed 推送模組
│   │       ├── users/            # 使用者與身分模組 (USER, STAFF, ADMIN)
│   │       ├── app.module.ts
│   │       └── main.ts
│   └── web/                      # React + TypeScript + Vite + PWA 前端
│       ├── Dockerfile
│       ├── public/               # 公會盾徽 Logo (favicon.svg)、PWA 安裝圖示與靜態資產
│       ├── src/
│       │   ├── components/
│       │   │   ├── actor/               # 世界角色終端 (/actor/boss、/actor/shop/:shopId)
│       │   │   ├── admin/               # 管理員元件 (Dashboard、名冊、階級、憑證)
│       │   │   ├── adventurer/          # 冒險者元件 (AdventurerPage、RankBadge、CredentialList、InventoryCard)
│       │   │   ├── common/              # 共享版面原語 (PageContainer、PageHeader 等)
│       │   │   ├── display/             # 世界呈現終端 (跟隨模式 /display、Guild / Shop / Boss / Status / Leaderboard / Prize Display)
│       │   │   ├── feedback/            # 遊戲即時回饋覆蓋層 (GameFeedbackOverlay)
│       │   │   ├── guild/               # 公會櫃台 (GuildCounter) 與 /guild 終端機，含裝備面板
│       │   │   ├── pixel/               # 像素 RPG 風格 (點陣字型、視窗、角色與場景繪製)
│       │   │   ├── staff/               # 工作人員總控台 (/staff) 與狀態查詢崗位
│       │   │   ├── status/              # 冒險者狀態終端 (/status) 與共用狀態畫面
│       │   │   ├── AdminView.tsx        # 公會管理員控制台版面
│       │   │   ├── Adventurer*View.tsx  # 冒險者儀表板、檔案、任務、獎勵頁
│       │   │   └── LoginView.tsx        # 公會身分驗證登入介面
│       │   ├── context/
│       │   │   └── AuthContext.tsx      # 全域身分狀態與 Token 管理
│       │   ├── hooks/
│       │   │   ├── useGameEvents.ts     # WebSocket 即時事件訂閱與自動重連
│       │   │   ├── useLevelGuide.ts     # 等級門檻與技能解鎖表 (狀態查詢與 Boss 待機畫面)
│       │   │   ├── useNfcScanner.ts     # Web NFC 冒險者卡與行動卡讀取 (Android Chrome)
│       │   │   ├── useViewport.ts       # 視窗尺寸 (像素場景縮放)
│       │   │   └── useQrScanner.ts      # 相機 QR 掃描 (所有刷卡終端；BarcodeDetector 優先、jsQR 備援；支援連續掃描)
│       │   ├── layouts/                 # UserLayout / AdminLayout
│       │   ├── router/
│       │   │   ├── Router.tsx           # 路由提供者與權限跳轉守衛
│       │   │   └── routeAccess.ts       # 各角色可進入的路徑與登入後落點
│       │   ├── theme/                   # MUI 主題 (palette、typography)
│       │   ├── types/                   # 前端共用型別 (auth、battle、feedback、progression、quest、shop、stage)
│       │   ├── utils/
│       │   │   ├── apiFetch.ts          # 帶工作人員 Token 呼叫世界節點端點 (401 導回登入)
│       │   │   ├── audioEffects.ts      # 戰鬥音效
│       │   │   ├── itemIcons.ts         # 物品圖示與數值標籤
│       │   │   ├── scanFeedback.ts      # 刷卡即時回饋 (震動、音效、閃光)
│       │   │   ├── shopOffers.ts        # 商品鎖定標籤與購買後重新判定 (店主手機與商店大螢幕共用)
│       │   │   ├── skillCards.ts        # 技能卡組合圖示 (狀態畫面與 Boss 待機畫面共用)
│       │   │   └── scanPayload.ts       # 身分卡／行動卡 payload 解析
│       │   ├── App.tsx                  # 應用程式進入點與路由分發
│       │   ├── App.css
│       │   └── index.css
│       └── vite.config.ts        # Vite 與 VitePWA 外掛配置
├── packages/
│   └── shared/                   # 未來共用型別與工具函式庫
├── games/
│   └── kids-adventure/           # 遊戲專案配置（首個 MVP 落地案例：兒童冒險與獎勵系統）
├── infrastructure/
│   ├── database/migrations/      # 預留目錄 (.gitkeep)；Prisma 遷移位於 apps/api/prisma/migrations
│   └── nginx/                    # Nginx 反向代理配置與 TLS 憑證目錄
│       ├── nginx.conf            # Nginx 設定檔 (HTTPS 443, /、/api 與 /ws 路由)
│       ├── certs/                # TLS 憑證與金鑰目錄 (.gitkeep，不提交金鑰)
│       └── generate-cert.sh      # 開發用自簽 TLS 憑證產生腳本 (支援 SAN)
└── docs/
    ├── game-design.md            # 實體 RPG 遊戲平台設計規格書 (World Node, Actor Mode, 雙軌資源)
    ├── specs/                    # Vertical Slice 需求規格
    │   ├── action-card-battle.md
    │   ├── adventurer-progression.md
    │   ├── shop-equipment.md
    │   └── staff-console.md
    ├── architecture/             # 架構與領域模型技術文件
    │   ├── domain-model.md
    │   └── system-architecture.md
    └── development/              # 開發流程指南
        ├── dependency-policy.md
        └── getting-started.md
```

---

## Quickstart (Docker Compose)

Docker Compose 是本專案 MVP 的整合運行與環境標準，以 Nginx 作為單一 HTTPS 對外入口。

### 1. 環境變數設定

```bash
cp .env.example .env
```

| 變數 | 開發 | 正式環境 |
| :--- | :--- | :--- |
| `SEED_DEMO_DATA` | `true`：建立測試帳號與測試卡，登入頁顯示一鍵代入按鈕，各崗位顯示測試卡按鈕 | `false`（未設定時也是 `false`） |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | 可留空 | 必填（密碼至少 8 個字元）。僅在資料庫沒有任何 `ADMIN` 帳號時用來建立第一位管理員，之後請在管理後台更改密碼 |
| `CARD_BASE_URL` | 可留空：使用目前開啟的網址 | 正式網域，例如 `https://adventure.example.com`。會寫在每張實體卡片上，大量製卡前請先確定 |
| `JWT_SECRET` | 可用範例值 | 必填自己的隨機值（至少 32 個字元，可用 `openssl rand -hex 32` 產生），否則 API 不會啟動 |
| `POSTGRES_PASSWORD` | 可用範例值 | 必須換成自己的隨機值；範例值公開在原始碼中 |

> 變更 `SEED_DEMO_DATA` 或 `CARD_BASE_URL` 後需以 `docker compose up --build` 重新建置 Web 映像檔。曾以測試資料啟動過的資料庫會保留測試帳號，正式環境請使用全新的資料庫。

### 2. 產生開發用 TLS 憑證

啟動前請先產生本機開發用自簽 TLS 憑證：

```bash
# 本地 localhost 測試：
./infrastructure/nginx/generate-cert.sh

# 或區域網路 (LAN) 行動裝置測試：
./infrastructure/nginx/generate-cert.sh 192.168.1.100
```

> 亦可直接執行 OpenSSL 命令：
> ```bash
> openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
>   -keyout infrastructure/nginx/certs/server.key \
>   -out infrastructure/nginx/certs/server.crt \
>   -subj "/CN=localhost" \
>   -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
> ```

### 3. 啟動完整服務棧

```bash
docker compose up --build
```

Compose 會依序啟動：
1. `postgres`（含 Healthcheck）
2. `api`（等候 postgres ready 後自動執行 Prisma 遷移、資料庫 Seed 並啟動服務）
3. `web`（等候 api 後啟動內部預覽服務）
4. `nginx`（反向代理閘道，對外暴露 80 與 443 埠，將 `/` 導向 `web:5173`，將 `/api/` 與 `/ws` 導向 `api:3000`）

### 4. 連接埠需求與網路架構 (Port Requirements & Network Architecture)

專案依照運行情境（Docker Compose 整合運行 vs. 本機原始碼開發）所需開放或使用的連接埠如下：

#### (1) Docker Compose 整合運行（宿主機 / 防火牆開放連接埠）

| 連接埠 (Port) | 協定 | 對應服務 | 存取方向 / 角色 | 說明與安全建議 |
| :--- | :--- | :--- | :--- | :--- |
| **80** | TCP (HTTP) | `nginx` | 對外開放 (Inbound) | HTTP 入口，自動 301 轉址導向 HTTPS (Port 443) |
| **443** | TCP (HTTPS / WSS) | `nginx` | 對外開放 (Inbound) | **主要對外安全入口**。反向代理前端 Web (`/`)、後端 REST API (`/api`) 與即時 WebSocket (`/ws`)，提供 PWA 必要之 Secure Context |

> **Docker 內部虛擬網路連接埠（未對宿主機開放）**：
> - `5432` (`postgres` 容器)：PostgreSQL 資料庫通訊埠，僅供 `api` 容器於 Docker 內部網路互連。若需進行資料庫維運或檢視，可使用 `docker exec -it adventure-postgres psql -U adventure_user -d adventure_platform` 或臨時維運容器。
> - `3000` (`api` 容器)：NestJS 內部監聽埠，僅供 Nginx 透過 Docker 內部網路反向代理 (`http://api:3000`)。
> - `5173` (`web` 容器)：React 前端預覽服務內部監聽埠，僅供 Nginx 透過 Docker 內部網路反向代理 (`http://web:5173`)。

##### Docker Network 架構與 Nginx 固定 IP 配置

- **網路名稱**：`adventure-platform_default`
- **驅動與子網路**：Bridge / `172.18.0.0/16`
- **Nginx 固定 IP**：`172.18.0.10`（於 `compose.yaml` 中固定，避免容器重建後 IP 變動導致宿主機 firewalld 轉送規則失效）
- **Web / API / Postgres**：由 Docker 於 `172.18.0.0/16` 網段內動態配發，容器間持續透過 Docker 內嵌 DNS 服務名稱 (`web`, `api`, `postgres`) 進行互連。
- **Nginx 動態解析上游**：`nginx.conf` 透過 `resolver 127.0.0.11`（Docker 內嵌 DNS）於請求時解析 `api` / `web`，因此單獨重建 `api` 或 `web` 容器後即使 IP 改變也不需重啟 Nginx。

```text
Host Network (Debian 13)
└── Docker Network: adventure-platform_default (Subnet: 172.18.0.0/16)
    ├── nginx    ──► 固定 IP: 172.18.0.10 (宿主機發布 Ports: 80, 443)
    ├── web      ──► 動態 IP (內部埠: 5173)
    ├── api      ──► 動態 IP (內部埠: 3000)
    └── postgres ──► 動態 IP (內部埠: 5432)
```

##### 宿主機防火牆 (firewalld) 與 StrictForwardPorts 注意事項

宿主機防火牆規則由管理者自行維護，Docker 與專案配置不得自動變更：
- 若宿主機啟用 `firewalld` 且設定 `StrictForwardPorts=yes`，轉送至 Nginx 的規則應導向固定 IP `172.18.0.10:80` 與 `172.18.0.10:443`。
- 為確保 Docker 橋接網段內部通訊及容器連外順暢，管理者可將自訂網段加入 `trusted` 區域：
  ```bash
  sudo firewall-cmd --permanent --zone=trusted --add-source=172.18.0.0/16
  sudo firewall-cmd --reload
  ```
- 容器重建後確認 Nginx 固定 IP 指令：
  ```bash
  docker inspect adventure-nginx --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}'
  ```

#### (2) 本機原始碼開發模式 (`pnpm` Source-Level Dev)

若不透過 Docker 執行整套服務，而是於本機執行 `pnpm` 指令開發時：

| 連接埠 (Port) | 協定 | 啟動指令 | 預設網址 | 說明 |
| :--- | :--- | :--- | :--- | :--- |
| **5173** | TCP (HTTP) | `pnpm dev:web` | `http://localhost:5173` | Vite 前端開發伺服器（支援 HMR 熱重載與代理轉發） |
| **3000** | TCP (HTTP/WS) | `pnpm dev:api` | `http://localhost:3000` | NestJS 後端開發伺服器（可透過 `PORT` 環境變數自訂） |
| **5432** | TCP (PostgreSQL) | `docker compose up -d postgres` | `localhost:5432` | 本機開發用 PostgreSQL 容器實例 |

### 5. 服務存取與主要 API 端點

| 服務 / API | 網址 | 說明 |
| :--- | :--- | :--- |
| **Web 前端 (PWA)** | [https://localhost](https://localhost) | 前端入口（未登入自動導向 `/login`） |
| **Health API** | [https://localhost/api/v1/health](https://localhost/api/v1/health) | 健康檢查，回傳 `{"status":"ok"}` |
| **Auth API** | [https://localhost/api/v1/auth/login](https://localhost/api/v1/auth/login) | 登入端點（簽發 JWT） |
| **Admin API** | [https://localhost/api/v1/admin/summary](https://localhost/api/v1/admin/summary) | 管理員保護端點（僅限 ADMIN，USER 存取回傳 403） |
| **Staff Accounts API** | `GET`、`POST https://localhost/api/v1/users/staff` | 工作人員帳號名單與建立；`PATCH /users/staff/:id` 設定公會管理員（僅限 ADMIN） |
| **Promotions API** | `POST https://localhost/api/v1/promotions` | 送出晉升申請（STAFF、ADMIN；需先通過考核）；`/:id/approve`、`/:id/reject` 審核（ADMIN 或公會管理員）；`GET /promotions?status=` 查詢（僅限 ADMIN）；`GET /promotions/mine` 查詢自己的進度 |
| **Ranks API** | [https://localhost/api/v1/ranks](https://localhost/api/v1/ranks) | 查詢所有冒險者階級（F 到 S） |
| **Adventurers API** | [https://localhost/api/v1/adventurers](https://localhost/api/v1/adventurers) | 查詢冒險者檔案（STAFF／ADMIN）；一步登記並發卡 (`POST /adventurers/register`) 與建立檔案 (`POST`) 僅限 ADMIN |
| **Credentials API** | [https://localhost/api/v1/credentials](https://localhost/api/v1/credentials) | 查詢冒險者憑證（STAFF／ADMIN）；登記 (`POST`)、停用或恢復 (`PATCH /credentials/:id`) 與補發 (`POST /credentials/:id/replace`) 僅限 ADMIN |
| **Quests API** | [https://localhost/api/v1/quests](https://localhost/api/v1/quests) | 查詢公會可用任務清單；`POST /quests`、`PUT /quests/:id` 新增與編輯、`GET /admin/quests` 查詢全部任務（僅限 ADMIN） |
| **PlayerQuests API** | `POST https://localhost/api/v1/player-quests` | 接取任務（綁定冒險者憑證與任務）。本列起至 Battles API 的寫入端點僅限 STAFF、ADMIN |
| **Claim Reward API** | `POST https://localhost/api/v1/player-quests/:id/claim` | 領取任務達成報酬（原子寫入 Gold / Merit） |
| **Confirm / Abandon Quest API** | `POST https://localhost/api/v1/player-quests/:id/confirm`、`/abandon` | 現場確認完成並發放報酬；放棄尚未完成的任務 |
| **Guild Scan API** | `POST https://localhost/api/v1/guild/scan` | 公會終端掃描冒險者憑證，回傳角色狀態、任務與晉升進度 |
| **Shops API** | `POST https://localhost/api/v1/shops/:shopId/scan`、`/purchases`、`/preview` | 商店掃卡（可購清單與鎖定原因）、購買交易與同步選中商品到大螢幕；`GET /shops/:shopId` 取得商品目錄；`/admin/shops/:shopId/items` 查詢全部商品、新增與編輯（僅限 ADMIN） |
| **Inventory API** | `GET https://localhost/api/v1/players/:playerId/inventory` | 冒險者背包與裝備；`POST /players/:playerId/equipment` 裝備、`DELETE /players/:playerId/equipment/:slot` 卸下 |
| **Bosses API** | [https://localhost/api/v1/bosses](https://localhost/api/v1/bosses) | 查詢世界 Boss 列表、數值與勝利獎勵；`PATCH /bosses/:id` 設定 HP、攻擊力與獎勵（僅限 ADMIN） |
| **Battles API** | `POST https://localhost/api/v1/battles` | 發起 Boss 戰鬥與攻擊結算 (`/attack`)；行動卡刷入 `POST /battles/:id/cards`；`GET /battles/active` 查詢崗位上沒打完的戰鬥，`POST /battles/:id/abandon` 放棄。開戰、攻擊與刷卡需帶 `requestId`，重複送出只算一次；存檔失敗回 `503`，這一步不算 |
| **Training API** | `POST https://localhost/api/v1/battles/training`、`GET /training/settings` | 開始練功（僅限 STAFF、ADMIN），之後的攻擊、刷卡與放棄沿用 Battles API；查詢練功規則（公開），`PUT /training/settings` 修改（僅限 ADMIN） |
| **Chests API** | `POST https://localhost/api/v1/chests/:id/open`、`GET`／`PUT /admin/chest-settings` | 打開寶箱並在 `displayId` 的大螢幕播放（僅限 STAFF、ADMIN），重複打開回傳相同內容、不會多給；查詢與修改寶箱機率（僅限 ADMIN） |
| **Mazes API** | `GET https://localhost/api/v1/mazes`、`POST /mazes/places/:id/arrive`、`/mazes/visits/:id/open-chest`、`/mazes/:id/enter`、`/mazes/walk/move`、`/mazes/walk/leave`、`/battles/maze` | 開放中的迷宮、刷卡抵達、在大螢幕上走動、打開小寶箱與開始戰鬥（僅限 STAFF、ADMIN）；`/admin/mazes` 管理迷宮（僅限 ADMIN） |
| **Action Cards API** | [https://localhost/api/v1/action-cards](https://localhost/api/v1/action-cards) | 查詢啟用中的行動卡（手動模式與列印 QR 使用） |
| **Level Guide API** | [https://localhost/api/v1/status/levels](https://localhost/api/v1/status/levels) | 各等級功績門檻與技能解鎖等級（公開；供狀態查詢與 Boss 待機畫面） |
| **Status Scan API** | `POST https://localhost/api/v1/status/scan` | `/status` 終端與狀態查詢崗位刷卡：等級進度、已學會與未解鎖技能、NEW 標記（公開；同時推送 `status.viewed`） |
| **Leaderboard API** | [https://localhost/api/v1/leaderboard](https://localhost/api/v1/leaderboard) | 累計功績前十名（公開；只含名次、顯示名稱、階級、等級與功績） |
| **Gold API** | `GET`／`POST https://localhost/api/v1/admin/adventurers/:id/gold`、`GET /admin/gold-audit` | 金幣紀錄、手動調整與對帳（僅限 ADMIN） |
| **Prizes API** | [https://localhost/api/v1/prizes](https://localhost/api/v1/prizes) | 開放兌換的獎品（公開）；`POST /prizes/scan`、`/preview`、`/redemptions` 供兌換所刷卡、同步大螢幕與兌換（僅限 STAFF、ADMIN）；`/admin/prizes`、`/admin/prize-redemptions` 管理獎品、庫存與兌換紀錄（僅限 ADMIN） |
| **Stage API** | [https://localhost/api/v1/stage](https://localhost/api/v1/stage) | 查詢工作人員目前崗位（公開）；`PUT /stage` 切換崗位並推送 `stage.changed`、`POST /stage/clear` 讓崗位大螢幕回到待機（僅限 STAFF、ADMIN） |
| **Events WebSocket**| `wss://localhost/ws` | 即時事件閘道，以 `?displayId=` 訂閱崗位；每次連上先送 `screen.snapshot`，之後推送事件（`player.*`, `battle.*`, `training.completed`, `chest.opened`, `quest.*`, `quests.changed`, `shops.changed`, `leaderboard.changed`, `prizes.changed`, `prize.*`, `shop.*`, `equipment.*`, `card.*`, `skill.*`, `adventurer.level_up`, `adventurer.rank_up`, `stage.changed`, `status.viewed`, `guild.scanned`, `station.cleared`, `maze.*`） |
| **PostgreSQL** | 內部 `postgres:5432` | 資料庫連接埠（Docker 整合環境僅限內部存取；本機原始碼模式可按需暴露） |

> **瀏覽器自簽憑證警告說明**：本地自簽憑證未經公認 CA 簽署，首次進入瀏覽器會顯示安全警告（如「您的連線不是私人連線」），請點選 **進階** ──► **繼續前往 localhost（不安全）** 即可正常使用。

### 6. 行動裝置與區域網路 (LAN) PWA 測試

PWA 功能（Web App Manifest 安裝、Service Worker 快取）嚴格要求在安全上下文（Secure Context, HTTPS 或 localhost）下執行。若欲於同 Wi-Fi 網段之手機或平板測試：
1. 查詢開發主機區域網路 IP（例如 `192.168.1.100`）。
2. 執行包含該 IP 之憑證產生腳本：
   ```bash
   ./infrastructure/nginx/generate-cert.sh 192.168.1.100
   ```
3. 啟動服務棧：`docker compose up -d`
4. 於手機瀏覽器開啟 `https://192.168.1.100`，接受自簽憑證警告。
5. 驗證 Web App Manifest 與 Service Worker 均於 HTTPS 下成功註冊，無 Mixed Content 錯誤。

> **安全性注意事項**：此自簽憑證僅供本地開發與區域網路驗證使用，嚴禁於生產環境部署。產生的私鑰已加入 `.gitignore` 排除清單，不得提交至版本控制庫。

## Development Seed Data

`prisma db seed` 會建立以下預設資料，API 容器每次啟動也會執行。標示（測試）的帳號、檔案與憑證僅在 `SEED_DEMO_DATA=true` 時建立，且只在不存在時建立：重新啟動不會重設既有帳號的密碼、金幣或功績。任務同樣只在不存在時建立，後台的修改會保留。要還原測試資料，請重建資料庫。
- **預設階級**：Rank F、E、D、C、B、A、S（具有升階門檻與排序）。
- **（測試）管理員**：`username: admin`, 密碼: `admin123`（角色: `ADMIN`）── 登入後進入 `/admin`。
- **（測試）工作人員**：`username: staff`, 密碼: `staff123`（角色: `STAFF`，公會管理員）── 登入後進入 `/staff`。
- **（測試）冒險者**：`username: adventurer`, 密碼: `adventurer123`（角色: `USER`）── 登入後進入 `/user`。
- **（測試）冒險者個人檔案**：名稱 `Rookie Adventurer`，預設階級為 `Rank F`。
- **（測試）Demo 冒險者**：`aria`（Aria）與 `leon`（Leon），密碼同為 `adventurer123`（角色: `USER`）。
- **（測試）憑證**：`ADV-DEV-001-QR` (`QRCODE`) 與 `ADV-DEV-001-NFC` (`NFC`) 屬於 Rookie Adventurer；`cred-demo-001` 屬於 Aria、`cred-demo-002` 屬於 Leon（皆為 `QRCODE`）。
- **（測試）獎品**：冒險貼紙（150 金幣）、公會徽章（400 金幣）、小龍玩偶（900 金幣）。
- **（測試）迷宮**：王城遠征（`maze-demo`），有風之鎮、廢棄礦坑、迷霧森林與王城四個地點；史萊姆地下城（`maze-demo-screen`），在大螢幕上走的地圖。
- **世界 Boss**：`boss-01` Black Knight（HP 150，勝利獎勵 30 Gold / 5 功績）。
- **迷宮敵人**：`slime` 史萊姆與 `dungeon-king` 地城之王。
- **任務**：`公會新手報到`（`quest-starter-001`，現場確認，每人 1 次，30 Gold / 50 功績）與 `討伐黑騎士`（`quest-defeat-black-knight`，目標 `boss-01`，每人 5 次，報酬 100 Gold / 30 功績）。
- **初始獎勵骨架**：`Guild Welcome Badge`（`virtual_item` 類型，演示擴充點）。

> ⚠️ 上述帳號與憑證僅供本地開發與測試使用。

---

## Source-Level Local Development

進行原始碼日常開發時，可直接透過 `pnpm` 搭配本機或容器資料庫：

### 1. 安裝所有相依套件

```bash
pnpm install
```

### 2. 啟動本機 PostgreSQL

```bash
docker compose up -d postgres
```

### 3. 資料庫遷移與 Seed

```bash
# 產生 Prisma Client
pnpm prisma:generate

# 執行資料庫遷移
pnpm --filter @adventure-platform/api db:migrate

# 寫入預設階級、遊戲資料與開發測試帳號
SEED_DEMO_DATA=true pnpm --filter @adventure-platform/api db:seed
```

### 4. 啟動個別開發服務

- **前端開發模式 (Vite Dev Server)**：
  ```bash
  pnpm dev:web
  ```

- **後端開發模式 (NestJS Watch)**：
  ```bash
  SEED_DEMO_DATA=true pnpm dev:api
  ```

### 5. 執行測試與建置

- **執行測試**：
  ```bash
  pnpm test
  ```

- **全專案建置**：
  ```bash
  pnpm build
  ```

---

## Documentation

- 領域模型與階級憑證架構：[docs/architecture/domain-model.md](docs/architecture/domain-model.md)
- 系統架構詳細說明：[docs/architecture/system-architecture.md](docs/architecture/system-architecture.md)
- Shop + Equipment 需求規格：[docs/specs/shop-equipment.md](docs/specs/shop-equipment.md)
- Action Card Battle 需求規格：[docs/specs/action-card-battle.md](docs/specs/action-card-battle.md)
- Adventurer Progression 需求規格：[docs/specs/adventurer-progression.md](docs/specs/adventurer-progression.md)
- Staff Console 需求規格：[docs/specs/staff-console.md](docs/specs/staff-console.md)
- 本地開發完整指引：[docs/development/getting-started.md](docs/development/getting-started.md)
- 依賴與版本策略規範：[docs/development/dependency-policy.md](docs/development/dependency-policy.md)
- Agent 開發規範：[AGENTS.md](AGENTS.md)
