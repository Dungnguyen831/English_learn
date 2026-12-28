# ARCHITECTURE.md — Kiến trúc Hệ thống & Nền tảng Kỹ thuật

> **Dự án:** English_learn (Tên mã gợi ý: **EchoFlow / FluentArcade** — có thể đổi tên thương hiệu sau)  
> **Giai đoạn 1 (Dogfooding):** Web Prototype / PWA tối ưu cho việc tự học Nghe–Nói thực chiến hàng ngày với chi phí AI gần bằng $0.  
> **Giai đoạn 2 (Scale & Thương mại hóa):** Mở rộng sang Mobile App (iOS/Android), Multi-user, Freemium Billing, đồng bộ đa thiết bị Offline-First và tối ưu hạ tầng Media/AI.

---

## 1. Phân tích & Chốt Tech Stack Đa nền tảng

### 1.1. So sánh Frontend Đa nền tảng

| Tiêu chí | Phương án A: Monorepo (`Next.js` Web/PWA + `Flutter` Mobile) | Phương án B: `Flutter` (Mobile + Web) + `Astro` (Landing Page) |
| :--- | :--- | :--- |
| **Tốc độ làm Web Prototype (Giai đoạn 1)** | **Rất nhanh.** 1 codebase TypeScript end-to-end (UI + Domain + API), hot-reload tức thì, deploy PWA dùng được ngay trên cả Laptop & trình duyệt Mobile. | Trung bình. Phải duy trì thêm Astro cho Landing/SEO, đồng thời xử lý các ngoại lệ đặc thù của Flutter Web. |
| **Độ trễ Audio, Mic & Phím tắt trên Web** | **Xuất sắc.** Truy cập trực tiếp Web Audio API (`AudioContext`, `AnalyserNode`, `MediaRecorder`), phím tắt hệ thống (`Space`, `R`, `Enter`, `1-9`), không có lớp cầu nối Canvas/JS interop. | Hạn chế hơn trên Web. Mobile Safari audio unlock, thu âm micro, focus bàn phím và hiệu năng CanvasKit/WasmGC có nhiều điểm ma sát. |
| **Thẩm mỹ kiểu Linear/Notion + Phụ đề IPA** | **Sắc nét tuyệt đối.** DOM/CSS native, font chữ & ký tự phiên âm IPA (`/ˈwɑːnə/`, `/ɾ/`) hiển thị sắc nét, tải trang đầu `< 1s`, hỗ trợ SEO tự nhiên cho Giai đoạn 2. | Bundle khởi chạy đầu 2–4MB, render bằng Canvas khiến chữ nhỏ/IPA và hành vi cuộn/chọn chữ trên Desktop kém tự nhiên hơn Web thuần. |
| **Trải nghiệm Mobile Native (Giai đoạn 2)** | **Xuất sắc** khi thêm `apps/mobile` bằng Flutter (120fps, haptics khi ăn Combo, background audio, SQLite offline). | **Xuất sắc**, dùng luôn 1 codebase Dart cho cả iOS/Android. |
| **Chi phí bảo trì dài hạn** | Giai đoạn 2 có 2 lớp UI (React & Flutter), nhưng dùng chung 100% Backend API, DB, OpenAPI Contracts, Design Tokens (`tokens.json`) và JSON Test Vectors cho thuật toán FSRS/Game. | 1 codebase cho App UI, nhưng vẫn phải chia tách Astro cho web marketing và đối mặt hạn chế của Flutter Web trên Desktop. |

### 1.2. Quyết định chốt (Recommended): **Phương án A — Monorepo (`pnpm` + `Turborepo`)**

1. **Giai đoạn 1 (Web-First Prototype & PWA):**
   - **Frontend Web:** `Next.js` (App Router) + `React` + `TypeScript` + **Vanilla CSS / CSS Modules** dựa trên hệ thống Design Tokens (`tokens.css`). Không phụ thuộc nặng vào CSS framework để kiểm soát tuyệt đối micro-animations, giao diện tập trung kiểu Linear và độ mượt 60fps của Audio Waveform.
   - **PWA (Progressive Web App):** Cài trực tiếp lên màn hình chính điện thoại (iOS/Android) kèm Service Worker cache sẵn audio bài học trong ngày để tự học mọi lúc trong Giai đoạn 1 mà chưa cần build Mobile Native.
2. **Giai đoạn 2 (Mobile Native Expansion):**
   - Thêm `apps/mobile` sử dụng **Flutter** theo kiến trúc chuẩn **MVVM + Repository Pattern** (chia rõ `ui/`, `domain/`, `data/`).
   - Đồng bộ tuyệt đối với Web nhờ 3 tài sản dùng chung trong Monorepo:
     - `packages/tokens`: Một file JSON duy nhất sinh ra `tokens.css` (Web) và `app_tokens.dart` (Flutter `ThemeExtension`).
     - `packages/contracts`: OpenAPI 3.1 + Zod schemas sinh tự động client types cho cả Web và Flutter.
     - `packages/domain/fixtures`: Bộ JSON Test Vectors chuẩn cho FSRS-5 và Game Scoring để bản Dart pass 100% cùng test case với bản TypeScript.

> **Ghi chú linh hoạt:** Nếu ưu tiên hàng đầu của bạn là trải nghiệm ứng dụng Native iOS/Android ngay trong tuần đầu tiên (chấp nhận trải nghiệm Web ở mức phụ), kiến trúc Backend, Database, AI Provider và Design Tokens dưới đây vẫn giữ nguyên 100% — chỉ thay client đầu tiên sang `apps/mobile` (Flutter). Tuy nhiên, với định hướng **làm Web Prototype trước rồi mở rộng sang Mobile**, **Phương án A** cho tốc độ và chất lượng trải nghiệm tốt nhất.

---

### 1.3. Backend, Database & Offline-First Sync

| Thành phần | Lựa chọn đề xuất | Lý do & Khả năng mở rộng |
| :--- | :--- | :--- |
| **API Layer** | **Hono** (TypeScript, chuẩn OpenAPI) nhúng trong Next.js Route Handlers ở Giai đoạn 1 -> tách chạy độc lập (`apps/api`) ở Giai đoạn 2 | Siêu nhẹ, chạy được trên Node.js, Docker, Cloud Run hoặc Edge. Tách hoàn toàn nghiệp vụ API khỏi Next.js nên khi có Flutter Mobile App ở Giai đoạn 2 chỉ cần deploy riêng `apps/api` mà không phải viết lại code. |
| **Database** | **PostgreSQL (Supabase)** + **Drizzle ORM** | Free tier rộng rãi cho Giai đoạn 1, có sẵn Row Level Security (RLS) cho đa người dùng ở Giai đoạn 2, hỗ trợ `JSONB` rất mạnh cho word timestamps/nối âm, và có sẵn `pgvector` nếu sau này cần tìm kiếm câu thoại theo ngữ nghĩa. Drizzle ORM nhẹ, type-safe tuyệt đối, migration SQL sạch. |
| **Auth & Billing** | Giai đoạn 1: Dev Local Profile / **Supabase Auth** <br> Giai đoạn 2: **Stripe** (Web) + **RevenueCat** (iOS/Android IAP) | Giai đoạn 1 không cần ma sát đăng nhập phức tạp; Giai đoạn 2 bật RLS và đồng bộ gói Free/Pro đa nền tảng qua bảng `user_entitlements`. |
| **Local DB (Offline-First)** | Web: **IndexedDB (Dexie.js)** + **Cache Storage API (Audio)** <br> Mobile (Giai đoạn 2): **Drift (SQLite)** + Local File Cache | Phản hồi thao tác chơi game `< 16ms` (zero network latency). Cho phép học tiếp khi mạng yếu/mất mạng và tự đồng bộ lại khi có kết nối. |

#### Cơ chế Offline-First & Multi-Device Sync (Outbox Pattern)
1. **Local-First Write:** Mọi kết quả mini-game (`game_sessions`), log ôn tập (`fsrs_review_logs`) và cập nhật thẻ (`user_vocab_fsrs_cards`) được ghi vào Local DB (IndexedDB / SQLite) **ngay lập tức** để UI và điểm Combo phản hồi tức thì.
2. **Idempotent Sync Outbox:** Mỗi hành động đẩy 1 bản ghi vào hàng đợi `sync_outbox` kèm `client_event_id` (UUIDv7).
3. **Background Push/Pull:**
   - `POST /api/v1/sync/push`: Gửi theo lô (batch) các sự kiện chưa đồng bộ; server dùng `ON CONFLICT (client_event_id) DO NOTHING` đảm bảo gọi lại nhiều lần không bao giờ bị trùng điểm/trùng log.
   - `GET /api/v1/sync/pull?cursor=<timestamp>`: Kéo các thay đổi từ thiết bị khác về máy.
4. **Conflict Resolution (Giải quyết xung đột):**
   - `game_sessions` và `fsrs_review_logs` là **append-only** -> không có xung đột.
   - `user_vocab_fsrs_cards`: Hợp nhất theo `last_review_at` mới nhất (hoặc replay lại từ `fsrs_review_logs` khi phát hiện lệch trạng thái giữa Laptop và Mobile).
5. **Pre-fetch Audio Queue:** Khi mở app, Service Worker âm thầm tải trước 15–20 clip học tiếp theo (format **Opus 32–48kbps**, mỗi clip 6s chỉ ~30KB -> 20 clip chỉ tốn ~600KB!).

---

### 1.4. Voice AI & Media Pipeline (Độ trễ thấp, Chi phí siêu tối ưu)

Nguyên tắc cốt lõi để **tiết kiệm 85–90% chi phí AI**:
> **Tách biệt Content Pipeline (Chạy 1 lần khi nạp bài học) khỏi Runtime Pipeline (Chạy lúc chơi).**  
> Các chế độ *Subtitle Scramble*, *Connected Speech Sniper* và phần lớn *Boss Fight* dùng dữ liệu đã tiền xử lý + audio cache trên R2 -> **Chi phí AI lúc chơi = $0, độ trễ = 0ms**. AI realtime chỉ kích hoạt khi thu âm *Shadowing Rhythm* hoặc nhập vai *NPC Survival*.

| Lớp dịch vụ | Giai đoạn 1 (Self-Study / Chi phí ~$0) | Giai đoạn 2 (Scale & Commercial SLA) | Mục đích & Tối ưu độ trễ |
| :--- | :--- | :--- | :--- |
| **Speech-to-Text (STT)** | **Groq Whisper** (`whisper-large-v3-turbo`) <br>*(+ Web Speech API live preview ở client)* | **Groq Whisper** hoặc **Gemini Transcribe 1** (`gemini-transcribe-1`, v1beta verbatim + word timestamps) | Độ trễ ~250–450ms cho clip 5–10s, trả word-level timestamps để chấm tốc độ & từ khóa trong *Shadowing Rhythm*. |
| **LLM (NPC & Coaching)** | **Gemini (`gemini-helium` & `gemini-3.5-flash-lite`)** qua `@google/genai` (Interactions API) <br>*(Fallback: **Groq Llama 3.3 70B / 3.1 8B**)* | **Gemini `gemini-helium`** (NPC thông minh, phản hồi tự nhiên) + **`gemini-3.5-flash-lite`** (chấm nhanh/JSON structured) <br>*(Gói Pro: **Gemini Live API `gemini-live-1`** qua WebRTC)* | Dùng Structured Output để NPC vừa đáp lời tự nhiên vừa trả về `{ goalProgress, turnPassed, naturalFixTip }` trong **1 lượt gọi duy nhất**. *(Không dùng các model legacy `gemini-2.0`/`2.5` đã lỗi thời).* |
| **Text-to-Speech (TTS)** | **Edge-TTS** (giọng Neural `en-US-AndrewNeural`, `en-US-AvaNeural`, $0) | **Gemini TTS** (`gemini-3.8-flash-lite-tts` / `gemini-3.8-flash-tts`) hoặc **Cartesia / ElevenLabs** | Giai đoạn 1 miễn phí hoàn toàn; Giai đoạn 2 đổi qua adapter có SLA thương mại và kiểm soát cảm xúc giọng nói tốt hơn. |
| **Audio Storage & CDN** | **Cloudflare R2** (Free tier 10GB, **Zero Egress Fees**) | **Cloudflare R2** + Custom CDN Domain | Miễn phí băng thông tải ra (egress = $0). Lưu toàn bộ clip & cache TTS dưới dạng `Opus` (fallback `MP3`/`AAC` nếu cần). |

---

## 2. Sơ đồ Kiến trúc Hệ thống

### 2.1. Tổng quan Kiến trúc & Luồng Dữ liệu

```mermaid
flowchart TD
    subgraph Clients["Client Layer (Offline-First)"]
        WEB["Web App / PWA (Next.js + Web Audio API)"]
        MOB["Mobile App - Phase 2 (Flutter MVVM)"]
        LDB["Local Storage (IndexedDB / SQLite + Audio Cache)"]
        WEB <--> LDB
        MOB <--> LDB
    end

    subgraph SharedCore["Shared Core & Contracts"]
        DOM["Domain Engines (FSRS-5, Scramble, Sniper, Shadowing, NPC, Boss)"]
        TOK["Design Tokens (tokens.json -> CSS & Dart)"]
        CON["API Contracts (Zod + OpenAPI 3.1)"]
    end

    subgraph Backend["Application & API Layer (Hono / Modular Monolith)"]
        API["REST & Streaming API (/api/v1/*)"]
        SYNC["Sync Engine (Idempotent Outbox Push/Pull)"]
        ORCH["Game & Voice Orchestrator"]
        API --> SYNC
        API --> ORCH
    end

    subgraph Ports["AI & Media Provider Ports (Swappable Adapters)"]
        STT["STTProvider (Groq Whisper / Gemini Transcribe / Mock)"]
        LLM["LLMProvider (Gemini Helium / Flash-Lite / Groq Llama / Mock)"]
        TTS["TTSProvider (Edge-TTS / Gemini TTS / Mock)"]
        R2P["MediaStorageProvider (Cloudflare R2 / Local FS)"]
    end

    subgraph Infra["Persistence & CDN"]
        PG["PostgreSQL (Supabase + Drizzle ORM)"]
        R2["Cloudflare R2 + Edge CDN (Opus Audio Cache)"]
    end

    WEB <--> API
    MOB <--> API
    WEB -. uses .-> DOM
    WEB -. uses .-> TOK
    MOB -. synced via fixtures .-> DOM
    MOB -. uses .-> TOK
    SYNC <--> PG
    ORCH <--> PG
    ORCH --> STT
    ORCH --> LLM
    ORCH --> TTS
    ORCH --> R2P
    R2P <--> R2
    WEB -. direct audio fetch .-> R2
    MOB -. direct audio fetch .-> R2
```

### 2.2. Luồng xử lý Độ trễ thấp cho NPC Survival (Voice Turn Sequence)

```mermaid
sequenceDiagram
    participant U as Player (Web/Mobile)
    participant A as Audio/Mic Engine
    participant B as Voice Orchestrator (API)
    participant S as STTProvider (Groq Whisper)
    participant L as LLMProvider (Gemini Helium)
    participant T as TTSProvider (Edge-TTS / Gemini TTS)
    participant C as Cloudflare R2 Cache

    U->>A: Giữ phím V / Nút Mic & Nói
    A->>A: VAD cắt khoảng lặng + nén Opus/WebM
    A->>B: POST /api/v1/quests/:runId/turn (audio blob)
    B->>S: transcribe(audio)
    S-->>B: transcript + speechRateWpm (~300ms)
    B->>L: evaluateAndReply(questState, transcript)
    Note over L: Single Structured Call: NPC reply + goalProgress + win/lose + quickFix
    L-->>B: npcReplyText + evaluation JSON (~450ms)
    B->>C: Check cache hash(voice + npcReplyText)
    alt Cache Hit
        C-->>B: Cached Audio URL (~20ms)
    else Cache Miss
        B->>T: synthesize(npcReplyText)
        T-->>B: audioBuffer (~350ms)
        B->>C: Store Opus audio (async)
    end
    B-->>U: Stream JSON + Audio Stream (Tổng TTFA ~1.1s)
    U->>U: Phát giọng NPC + cập nhật thanh Quest Progress & Turn Counter
```

---

## 3. Cấu trúc Thư mục (Clean Architecture + Feature-First Modular)

Tách bạch nghiêm ngặt 3 tầng:
- **`Domain` (`packages/domain`)**: 100% Pure TypeScript, không import React, Next.js, Drizzle hay SDK AI. Chứa toàn bộ luật chơi, tính điểm Combo, thuật toán **FSRS-5**, và các `Ports` (Interfaces).
- **`Data` (`packages/db`, `packages/ai-providers`, `apps/web/src/core/storage`)**: Thực thi các Ports (Repository kết nối DB/Local IndexedDB, Audio Cache, Adapter cho Groq/Gemini/Edge-TTS/R2).
- **`Presentation` (`apps/web/src/features`, `apps/web/src/core/ui`)**: Tổ chức theo **Feature-First**; UI component chỉ nhận state và phát sự kiện, không chứa công thức FSRS hay logic chấm điểm trực tiếp.

```text
English_learn/
├── ARCHITECTURE.md
├── DESIGN_SYSTEM.md
├── .env.example
├── package.json
├── pnpm-workspace.yaml
├── turbo.json
│
├── packages/
│   ├── tokens/                          # Single Source of Truth cho UI Tokens
│   │   ├── src/tokens.json              # W3C Design Tokens (Dark/Light, Type, Motion)
│   │   ├── scripts/build-tokens.ts      # Sinh CSS vars (Web) + Dart ThemeExtension (Flutter)
│   │   └── dist/
│   │       ├── tokens.css
│   │       └── app_tokens.dart
│   │
│   ├── domain/                          # PURE DOMAIN LAYER (Zero external I/O)
│   │   ├── src/
│   │   │   ├── entities/                # User, MediaClip, Transcript, FsrsCard, Quest...
│   │   │   ├── engines/
│   │   │   │   ├── fsrs/                # FSRS-5 scheduler + auto-rating mapper từ kết quả game
│   │   │   │   ├── scramble/            # Subtitle Scramble state machine, timer, combo, distractor mix
│   │   │   │   ├── sniper/              # Connected Speech Sniper gap evaluator & phonetic matching
│   │   │   │   ├── shadowing/           # Keyword coverage + rhythm/WPM alignment scorer
│   │   │   │   ├── npc-quest/           # Turn budget, win/fail evaluator, hint rules
│   │   │   │   └── boss-fight/          # FSRS due-card selector + Boss HP & weakness targeting
│   │   │   └── ports/                   # Interfaces: STTProvider, LLMProvider, TTSProvider, MediaStorage, Repos
│   │   └── fixtures/                    # JSON test vectors dùng chung xác thực TS & Dart/Flutter
│   │
│   ├── contracts/                       # Shared API DTOs & Zod + OpenAPI 3.1 schemas
│   │   └── src/
│   │       ├── clips.contract.ts
│   │       ├── sessions.contract.ts
│   │       ├── sync.contract.ts
│   │       └── quests.contract.ts
│   │
│   ├── ai-providers/                    # DATA ADAPTERS (Swappable via ENV)
│   │   └── src/
│   │       ├── stt/
│   │       │   ├── groq-whisper.adapter.ts
│   │       │   ├── gemini-transcribe.adapter.ts
│   │       │   └── mock-stt.adapter.ts
│   │       ├── llm/
│   │       │   ├── gemini.adapter.ts    # @google/genai (gemini-helium / gemini-3.5-flash-lite)
│   │       │   ├── groq-llama.adapter.ts
│   │       │   └── mock-llm.adapter.ts
│   │       ├── tts/
│   │       │   ├── edge-tts.adapter.ts
│   │       │   ├── gemini-tts.adapter.ts
│   │       │   └── mock-tts.adapter.ts
│   │       ├── storage/
│   │       │   ├── cloudflare-r2.adapter.ts
│   │       │   └── local-fs.adapter.ts
│   │       └── provider-factory.ts      # Dependency Injection container chọn adapter theo .env
│   │
│   └── db/                              # PostgreSQL Schema (Drizzle ORM) + Seed
│       └── src/
│           ├── schema/
│           │   ├── users.ts
│           │   ├── media.ts
│           │   ├── games.ts
│           │   ├── fsrs.ts
│           │   ├── quests.ts
│           │   └── audio-cache.ts
│           ├── migrations/
│           └── seed/                    # Bộ dữ liệu clip đời thực + nối âm + quest mẫu
│
├── apps/
│   ├── web/                             # GIAI ĐOẠN 1: Next.js App Router (Web + PWA)
│   │   ├── public/
│   │   │   ├── manifest.json            # PWA manifest
│   │   │   └── audio/samples/           # Clip âm thanh mẫu chạy offline không cần API key
│   │   └── src/
│   │       ├── app/                     # Next.js Routes & Layouts
│   │       │   ├── (shell)/             # Dashboard, /library, /boss-fight, /profile
│   │       │   ├── play/[mode]/[id]/    # Distraction-free Game Stage (ẩn sidebar)
│   │       │   └── api/[[...route]]/    # Hono API mounting point
│   │       ├── core/                    # Infrastructure & Design System Primitives
│   │       │   ├── audio/               # WebAudioEngine, WaveformPeaks, MicRecorder, CacheStore
│   │       │   ├── keyboard/            # Global Shortcut Controller (Space, R, Enter, 1-9, V)
│   │       │   ├── storage/             # Dexie IndexedDB + Outbox Sync Worker
│   │       │   └── ui/                  # AudioPlayer, Waveform, GameCard, WordTile, ComboBadge, MicButton, IpaText
│   │       └── features/                # Feature-First Modules
│   │           ├── dashboard/
│   │           ├── library/
│   │           ├── subtitle-scramble/
│   │           ├── connected-speech-sniper/
│   │           ├── shadowing-rhythm/
│   │           ├── npc-survival/
│   │           ├── boss-fight/
│   │           └── progress/
│   │
│   ├── api/                             # GIAI ĐOẠN 2: Standalone Hono Server (khi tách khỏi Next.js)
│   └── mobile/                          # GIAI ĐOẠN 2: Flutter Mobile App (MVVM + Drift SQLite)
│       └── lib/
│           ├── data/                    # models/, repositories/, services/
│           ├── domain/                  # models/, engines/ (verified vs packages/domain/fixtures)
│           └── ui/                      # core/ (app_tokens.dart), features/
│
└── tools/
    └── clip-ingestor/                   # CLI nội bộ cắt clip audio 5-8s, sinh timestamps, nối âm & distractors
```

---

## 4. Thiết kế Database Schema Cốt lõi (PostgreSQL / Supabase)

### 4.1. Sơ đồ Quan hệ Thực thể (ERD)

```mermaid
erDiagram
    users ||--o{ game_sessions : "plays"
    users ||--o{ user_vocab_fsrs_cards : "owns"
    users ||--o{ fsrs_review_logs : "records"
    users ||--o{ npc_quest_runs : "attempts"

    media_clips ||--|| transcripts : "has"
    media_clips ||--o{ game_sessions : "used_in"
    media_clips ||--o{ user_vocab_fsrs_cards : "source_for"

    user_vocab_fsrs_cards ||--o{ fsrs_review_logs : "history"
    game_sessions ||--o{ fsrs_review_logs : "triggers"

    npc_quests ||--o{ npc_quest_runs : "instantiates"
    npc_quests ||--o{ game_sessions : "tracks"

    users {
        uuid id PK
        text email UK
        text display_name
        text native_lang
        text target_cefr
        text plan_tier
        int daily_goal_xp
        int streak_count
        int longest_streak
        date last_active_date
        jsonb preferences_json
        timestamptz created_at
        timestamptz updated_at
    }

    media_clips {
        uuid id PK
        text slug UK
        text title
        text source_type
        text source_name
        text accent
        text difficulty_cefr
        int speech_rate_wpm
        int duration_ms
        text audio_r2_key
        text audio_codec
        jsonb waveform_peaks
        text_array tags
        boolean is_premium
        boolean published
        timestamptz created_at
    }

    transcripts {
        uuid id PK
        uuid clip_id FK
        text full_text
        text full_ipa
        text vi_meaning
        jsonb words_json
        jsonb connected_speech_features
        jsonb distractors_json
        jsonb key_chunks
        timestamptz updated_at
    }

    game_sessions {
        uuid id PK
        uuid client_event_id UK
        uuid user_id FK
        text mode
        uuid clip_id FK
        uuid quest_id FK
        int score
        int max_combo
        real accuracy_pct
        int avg_response_ms
        int replay_count
        int xp_earned
        text outcome
        jsonb result_payload
        timestamptz started_at
        timestamptz completed_at
        timestamptz synced_at
    }

    user_vocab_fsrs_cards {
        uuid id PK
        uuid user_id FK
        text card_type
        uuid clip_id FK
        text target_text
        text target_ipa
        text phenomenon_tag
        text context_vi
        text fsrs_state
        real stability
        real difficulty
        int elapsed_days
        int scheduled_days
        int reps
        int lapses
        real weakness_score
        timestamptz due_at
        timestamptz last_review_at
        timestamptz updated_at
    }

    fsrs_review_logs {
        uuid id PK
        uuid client_event_id UK
        uuid card_id FK
        uuid user_id FK
        uuid session_id FK
        smallint rating
        int response_ms
        real stability_before
        real stability_after
        real difficulty_before
        real difficulty_after
        timestamptz reviewed_at
    }

    npc_quests {
        uuid id PK
        text slug UK
        text title
        text setting_title
        text difficulty_cefr
        text npc_name
        text npc_role
        text npc_voice_id
        text npc_persona_prompt
        text player_goal
        jsonb fail_conditions
        int max_turns
        text opening_line
        text opening_audio_r2_key
        jsonb target_expressions
        boolean is_premium
    }

    npc_quest_runs {
        uuid id PK
        uuid user_id FK
        uuid quest_id FK
        text status
        int turns_used
        int max_turns
        jsonb turns_json
        jsonb final_summary
        timestamptz created_at
        timestamptz completed_at
    }

    audio_cache_entries {
        text cache_key PK
        text r2_key
        text provider
        text voice_id
        int duration_ms
        jsonb word_boundaries
        int byte_size
        int hit_count
        timestamptz created_at
        timestamptz last_accessed_at
    }
```

### 4.2. Chi tiết cấu trúc JSONB trọng yếu & Chiến lược Index

1. **`transcripts.words_json`** (Phục vụ *Subtitle Scramble*, *Shadowing Rhythm* & đồng bộ highlight theo playhead):
   ```json
   [
     { "index": 0, "text": "Wait,", "normalized": "wait", "startMs": 120, "endMs": 410, "ipa": "weɪt", "isFunctionWord": false },
     { "index": 1, "text": "what", "normalized": "what", "startMs": 430, "endMs": 580, "ipa": "wʌt", "isFunctionWord": true },
     { "index": 2, "text": "are", "normalized": "are", "startMs": 580, "endMs": 660, "ipa": "ər", "isFunctionWord": true },
     { "index": 3, "text": "you", "normalized": "you", "startMs": 660, "endMs": 790, "ipa": "jə", "isFunctionWord": true },
     { "index": 4, "text": "gonna", "normalized": "going to", "startMs": 790, "endMs": 1020, "ipa": "ˈɡənə", "isFunctionWord": true }
   ]
   ```
2. **`transcripts.connected_speech_features`** (Phục vụ *Connected Speech Sniper*):
   ```json
   [
     {
       "id": "cs_01",
       "spanWordIndices": [1, 2, 3],
       "writtenForm": "what are you",
       "spokenApprox": "whaddaya",
       "ipaSpoken": "/ˈwʌɾəjə/",
       "phenomenon": "flap_t_and_reduction",
       "explanationVi": "Âm /t/ kẹp giữa 2 nguyên âm chuyển thành Flap-T nhẹ như 'đ', 'are you' giảm âm thành 'ə-jə'."
     }
   ]
   ```
3. **`transcripts.distractors_json`** (Từ nhiễu nghe gần giống cho *Subtitle Scramble*):
   ```json
   [
     {
       "targetWordIndex": 0,
       "distractors": [
         { "text": "weight", "ipa": "weɪt", "reason": "Đồng âm (homophone)" },
         { "text": "wake", "ipa": "weɪk", "reason": "Âm cuối dễ lẫn khi nói nhanh" }
       ]
     }
   ]
   ```
4. **Cơ chế ẩn thuật toán FSRS-5 sau *Boss Fight*:**
   - Người chơi **không bao giờ phải tự bấm** nút thẻ flashcard nhàm chán (*Again / Hard / Good / Easy*).
   - `packages/domain/engines/fsrs` tự động suy ra `rating (1..4)` từ hành vi thực tế trong mini-game:
     - `1 (Again)`: Ghép sai / bắt sai nối âm / hết giờ / bỏ qua từ khóa chính khi shadowing.
     - `2 (Hard)`: Trả lời đúng nhưng phải bấm `R` nghe lại ≥ 3 lần hoặc thời gian phản xạ chậm (`> 1.8x` chuẩn).
     - `3 (Good)`: Trả lời đúng, nghe lại ≤ 1 lần, tốc độ phản xạ đạt chuẩn.
     - `4 (Easy)`: Đúng ngay lần nghe đầu tiên, không replay, đang giữ chuỗi Combo.
   - Truy vấn **Boss Fight** lấy thẻ đến hạn cực nhanh qua composite index:
     `CREATE INDEX idx_fsrs_user_due ON user_vocab_fsrs_cards (user_id, due_at ASC, weakness_score DESC);`

---

## 5. Provider Abstraction Interfaces & Cấu hình Môi trường

### 5.1. Lớp Interface tách biệt nhà cung cấp AI/Audio (`packages/domain/src/ports/`)

Mọi tính năng nghiệp vụ chỉ gọi qua các Interface này. Đổi nhà cung cấp (ví dụ: từ `edge-tts` sang `gemini-tts`, hoặc từ `groq-whisper` sang `gemini-transcribe`) **chỉ cần thay biến môi trường**, không sửa bất kỳ dòng code UI hay Game Engine nào.

```typescript
// packages/domain/src/ports/ai-media.ports.ts

export interface WordTimestamp {
  word: string;
  startMs: number;
  endMs: number;
  confidence?: number;
}

export interface STTResult {
  text: string;
  words: WordTimestamp[];
  durationMs: number;
  latencyMs: number;
  provider: string;
}

export interface STTProvider {
  readonly name: string;
  transcribe(input: {
    audio: Uint8Array;
    mimeType: string;
    language?: string;
    promptHint?: string; // Gợi ý ngữ cảnh/từ vựng để tăng độ chính xác
  }): Promise<STTResult>;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LLMProvider {
  readonly name: string;
  generateText(input: {
    messages: ChatMessage[];
    temperature?: number;
    maxTokens?: number;
  }): Promise<{ text: string; latencyMs: number; usage?: { inputTokens: number; outputTokens: number } }>;

  generateStructured<T>(input: {
    messages: ChatMessage[];
    schemaName: string;
    jsonSchema: Record<string, unknown>;
    temperature?: number;
  }): Promise<{ data: T; latencyMs: number }>;
}

export interface TTSResult {
  audio: Uint8Array;
  mimeType: 'audio/ogg' | 'audio/mpeg' | 'audio/wav';
  durationMs: number;
  wordBoundaries?: WordTimestamp[];
}

export interface TTSProvider {
  readonly name: string;
  synthesize(input: {
    text: string;
    voiceId: string;
    speed?: number; // 0.75 - 1.25
    style?: string; // Dùng cho Gemini TTS / ElevenLabs ở Giai đoạn 2
  }): Promise<TTSResult>;
}

export interface MediaStorageProvider {
  readonly name: string;
  exists(key: string): Promise<boolean>;
  putObject(key: string, body: Uint8Array, contentType: string): Promise<{ key: string; publicUrl: string }>;
  getUrl(key: string, options?: { signed?: boolean; expiresInSec?: number }): Promise<string>;
}
```

### 5.2. Cấu trúc `.env.example` (An toàn, không chứa secret thực)

```dotenv
# ==============================================================================
# APP & RUNTIME
# ==============================================================================
NODE_ENV=development
NEXT_PUBLIC_APP_URL=http://localhost:3000
# Bật mock mode khi chạy prototype / offline test mà không cần API key
AI_USE_MOCK_FALLBACK=true

# ==============================================================================
# DATABASE & AUTH (Supabase / PostgreSQL)
# ==============================================================================
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/english_learn
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# ==============================================================================
# AI & VOICE PROVIDER SELECTION (Đổi provider tại đây, không sửa code nghiệp vụ)
# ==============================================================================
# STT_PROVIDER: groq-whisper | gemini-transcribe | mock
STT_PROVIDER=groq-whisper

# LLM_PROVIDER: gemini | groq-llama | mock
LLM_PROVIDER=gemini

# TTS_PROVIDER: edge-tts | gemini-tts | mock
TTS_PROVIDER=edge-tts

# STORAGE_PROVIDER: cloudflare-r2 | local-fs
STORAGE_PROVIDER=local-fs

# ==============================================================================
# PROVIDER CREDENTIALS & MODELS
# ==============================================================================
# Google Gemini (@google/genai)
GEMINI_API_KEY=
GEMINI_LLM_MODEL=gemini-helium
GEMINI_FAST_MODEL=gemini-3.5-flash-lite
GEMINI_STT_MODEL=gemini-transcribe-1
GEMINI_TTS_MODEL=gemini-3.8-flash-lite-tts

# Groq (Whisper STT + Llama Fallback)
GROQ_API_KEY=
GROQ_STT_MODEL=whisper-large-v3-turbo
GROQ_LLM_MODEL=llama-3.3-70b-versatile

# Edge-TTS (Giai đoạn 1 - $0 cost)
EDGE_TTS_DEFAULT_VOICE=en-US-AndrewNeural

# Cloudflare R2 (Zero-Egress Audio Cache & Clips)
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=english-learn-media
R2_PUBLIC_BASE_URL=

# ==============================================================================
# PHASE 2: BILLING & OBSERVABILITY (Để trống ở Giai đoạn 1)
# ==============================================================================
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
REVENUECAT_WEBHOOK_SECRET=
```

---

## 6. Lộ trình Triển khai theo Giai đoạn

1. **Bước 2 (Khởi tạo nền tảng — sau khi duyệt):**
   - Khởi tạo Monorepo (`pnpm` + `Turborepo`), cấu hình TypeScript strict, tạo `packages/tokens`, `packages/domain` (kèm unit tests cho **FSRS-5** và **Subtitle Scramble Engine**), `packages/ai-providers` (Interfaces + Mock/Adapter skeleton), `packages/db` (Drizzle schema) và `apps/web` (Next.js App Router).
   - Xây dựng hệ thống Design System (`tokens.css` + Core UI Components: `AudioPlayer`, `AudioWaveform`, `GameCard`, `WordTile`, `ComboBadge`, `MicButton`, `IpaText`, `Keycap`).
2. **Bước 3 (Màn hình khung & Prototype chơi được ngay):**
   - Hoàn thiện App Shell (Dashboard "Hôm nay", Kho màn chơi, Hồ sơ tiến độ & chuỗi ngày) + Focus Mode Game Stage.
   - Hoàn thiện hoàn chỉnh **1 màn chơi mẫu đầu tiên** (**Subtitle Scramble** kèm chế độ giải mã nối âm sau khi thắng + dữ liệu mock phim đời thực + Web Audio synthetic/sample clips + phím tắt `Space` / `R` / `1-9` / `Backspace` / `Enter` + lưu tiến độ local IndexedDB).
3. **Các vòng lặp tiếp theo (Dogfooding -> Scale):**
   - Mở khóa lần lượt *Connected Speech Sniper*, *Shadowing Rhythm*, *NPC Survival* (kết nối Groq Whisper + Gemini Helium + Edge-TTS) và *Boss Fight* (tự sinh từ thẻ FSRS yếu).
   - Kết nối Supabase + Cloudflare R2 + công cụ `tools/clip-ingestor` để bạn tự nạp thêm clip phim/podcast yêu thích mỗi ngày.
   - Giai đoạn 2: Khởi tạo `apps/mobile` (Flutter) dùng chung API, Tokens và FSRS test fixtures.
