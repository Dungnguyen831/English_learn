# DESIGN_SYSTEM.md — Hệ thống Thiết kế UI/UX (Gamified Minimalism)

> **Ngôn ngữ thiết kế:** **Studio-Grade Gamified Minimalism** — kết hợp sự sắc bén, tĩnh lặng, độ tương phản cao của **Linear / Raycast / Pro Audio DAW** với cảm giác phản hồi cơ học (tactile), tức thì của **Arcade / Rhythm Game**.  
> **Đồng bộ đa nền tảng:** Định nghĩa 1 lần trong `packages/tokens/src/tokens.json` -> biên dịch sang CSS Custom Properties (`tokens.css` cho Web) và `ThemeExtension` (`app_tokens.dart` cho Flutter Mobile ở Giai đoạn 2).

---

## 1. Triết lý Thẩm mỹ & Quy tắc Cấm (Anti-Patterns)

### 1.1. 4 Nguyên tắc Thiết kế Cốt lõi
1. **Focus First, Game Feel Second:** Trong màn chơi game, 100% sự chú ý thuộc về **Sóng âm — Phụ đề/Khoảng trống — Phản hồi Combo**. Mọi chi tiết không phục vụ nghe/nói tức thì đều được ẩn vào Focus Mode.
2. **Tactile Feedback, Not Visual Noise:** Thay vì hiệu ứng lòe loẹt kéo dài, dùng phản hồi vật lý gọn gàng (`80–220ms`): phím từ lún nhẹ khi bấm, sóng âm đáp ứng theo biên độ giọng nói thật từ micro, cầu nối âm (`‿`) tự kéo các từ lại gần nhau khi giải đúng.
3. **Zero-Friction Interaction:** Trên Desktop, người dùng có thể hoàn thành cả phiên học 15 phút mà **không cần rời tay khỏi bàn phím** (`Space`, `R`, `1–9`, `Backspace`, `Enter`, `V`). Trên Mobile, mọi thao tác tương tác đặt trọn trong **Thumb Zone** (nửa dưới màn hình).
4. **High-Contrast Legibility for Phonetics:** Tiếng Anh đời thực, nghĩa tiếng Việt và phiên âm IPA (`/ˈwʌɾəjə/`) phải tách biệt rõ cấp bậc thị giác chỉ trong 1 cái liếc mắt.

### 1.2. Những lỗi thẩm mỹ TUYỆT ĐỐI TRÁNH
- **KHÔNG** dùng tông tím/violet phát sáng trên nền tối (AI-generated template cliché).
- **KHÔNG** dùng chữ gradient màu mè, viền phát sáng neon (glowing borders) hay background lưới/hạt (grid/particle mesh).
- **KHÔNG** dùng thẻ lồng thẻ quá 2 cấp (over-nested cards) hoặc nhồi nhét icon trang trí vô nghĩa.
- **KHÔNG** dùng các badge/pill nhấp nháy vô mục đích phía trên tiêu đề.
- **KHÔNG** dùng animation đếm ngược hay số điểm khiến layout bị giật ngang (luôn bật `tabular-nums`).

---

## 2. Hệ thống Màu sắc (Color Tokens)

Chế độ mặc định là **Dark Mode (Obsidian Audio Studio)** để giảm chói mắt khi tập trung nghe sâu buổi tối; hỗ trợ đầy đủ **Light Mode (Paper & Graphite)** chuyển mượt bằng thuộc tính `[data-theme="light"]`.

### 2.1. Surfaces, Borders & Text

| Token | Dark Mode (Default) | Light Mode | Vai trò sử dụng |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#0B0D10` | `#F7F8FA` | Nền trang chính (Obsidian Ink, dịu hơn `#000`) |
| `--bg-surface-1` | `#12151B` | `#FFFFFF` | Card nội dung, Sidebar, Thanh điều khiển Audio |
| `--bg-surface-2` | `#191D26` | `#EFF2F6` | Word Tile (thẻ ghép từ), Input, Slot trống |
| `--bg-surface-3` | `#222834` | `#E4E9F0` | Trạng thái Hover / Active nhấn xuống |
| `--bg-overlay` | `rgba(11, 13, 16, 0.84)` | `rgba(247, 248, 250, 0.86)` | Backdrop modal / Shortcut sheet (`blur(12px)`) |
| `--border-subtle` | `rgba(255, 255, 255, 0.07)` | `rgba(15, 23, 42, 0.07)` | Đường chia mảnh phân tách vùng nội dung |
| `--border-default` | `rgba(255, 255, 255, 0.12)` | `rgba(15, 23, 42, 0.13)` | Viền mặc định cho Card, Tile, Keycap |
| `--border-strong` | `rgba(255, 255, 255, 0.22)` | `rgba(15, 23, 42, 0.24)` | Viền khi hover / focus bàn phím |
| `--text-primary` | `#F3F5F8` *(16.8:1)* | `#0F172A` *(16.5:1)* | Phụ đề tiếng Anh, Tiêu đề, Word Tile |
| `--text-secondary` | `#9AA4B2` *(7.3:1)* | `#475569` *(7.0:1)* | Nghĩa tiếng Việt, mô tả màn chơi, metadata |
| `--text-muted` | `#7A8699` *(5.1:1)* | `#64748B` *(4.6:1)* | Gợi ý phím tắt, nhãn phụ, timestamp (đạt WCAG AA) |
| `--text-ipa` | `#7DD3FC` | `#0369A1` | Phiên âm IPA (`/ˈɡənə/`), tách biệt ngay với chữ thường |

### 2.2. Semantic & Game State Accents (Không dùng tím, rõ nghĩa tức thì)

| Trạng thái Game | Token chính | Dark Hex / Tint | Light Hex / Tint | Ngữ cảnh sử dụng |
| :--- | :--- | :--- | :--- | :--- |
| **Audio / Active Focus** | `--accent-primary` | `#38BDF8` *(tint `12%`)* | `#0284C7` *(tint `10%`)* | Playhead sóng âm, sóng đã phát, focus ring, nút hành động chính |
| **Đúng (Correct)** | `--state-correct` | `#22C55E` / fg `#4ADE80` *(tint `14%`)* | `#16A34A` / fg `#15803D` *(tint `11%`)* | Ghép đúng từ, bắt đúng nối âm, hoàn thành lượt NPC |
| **Sai / Nhiễu (Wrong)** | `--state-wrong` | `#F43F5E` / fg `#FB7185` *(tint `14%`)* | `#E11D48` / fg `#BE123C` *(tint `10%`)* | Chọn nhầm từ nhiễu, hết giờ, đứt chuỗi Combo |
| **Combo / Nối âm** | `--state-combo` | `#F59E0B` / fg `#FBBF24` *(tint `14%`)* | `#D97706` / fg `#B45309` *(tint `12%`)* | Chuỗi Combo, đánh dấu vùng nối âm/nuốt âm trên Waveform |
| **Đang thu âm (REC)** | `--state-recording` | `#EF4444` *(tint `16%`)* | `#DC2626` *(tint `12%`)* | Nút Mic đang bật, vòng phản hồi âm lượng RMS trực tiếp |

#### Thang tăng nhiệt Combo (Combo Escalation — Tinh tế, không lòe loẹt)
- `x2 – x4`: **Warm Amber** (`#F59E0B`)
- `x5 – x9`: **Studio Tangerine** (`#F97316`) — thanh viền năng lượng mảnh chạy dọc badge
- `x10+`: **Solar Gold** (`#EAB308` / fg `#FDE047`) — hiệu ứng ánh sáng quét ngang nhẹ 1 lần khi nhảy số

---

## 3. Typography & Hiển thị Phụ đề / Phiên âm IPA

### 3.1. Bộ Font (Google Fonts — Hỗ trợ hoàn hảo Tiếng Anh, Tiếng Việt & Ký tự IPA)

| Vai trò | Font Family | Lý do chọn |
| :--- | :--- | :--- |
| **UI & Phụ đề chính (`--font-sans`)** | **`Inter`** (kèm `font-feature-settings: "cv02", "cv03", "cv04", "cv11"`) | Phân biệt cực rõ `I / l / 1`, hỗ trợ dấu tiếng Việt chuẩn, đọc tốc độ cao ở câu thoại phim không mỏi mắt. |
| **Tiêu đề & Điểm số (`--font-display`)** | **`Space Grotesk`** (fallback `Inter`) | Gọn, sắc, có cá tính sản phẩm công nghệ/studio cho số Combo `x12`, Score, và tên chế độ chơi. |
| **IPA, Đồng hồ & Phím tắt (`--font-mono`)** | **`JetBrains Mono`, `Noto Sans`, monospace** | Fallback `Noto Sans` đảm bảo 100% ký tự IPA (`/ɾ/`, `/ʃ/`, `/ð/`, `/ŋ/`, `/ʌ/`, `/ˈ/`) không bị nhảy dòng hay lệch chiều cao. Luôn đi kèm `font-variant-numeric: tabular-nums`. |

### 3.2. Type Scale

| Cấp độ | Size (Desktop / Mobile) | Weight | Line Height | Tracking | Dùng cho |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `display-score` | `36px / 28px` | `700` | `1.05` | `-0.03em` | Tổng điểm cuối màn, Combo lớn, Streak |
| `heading-page` | `24px / 20px` | `600` | `1.25` | `-0.02em` | Tiêu đề trang (Dashboard, Kho màn chơi) |
| `heading-card` | `16px / 15px` | `600` | `1.35` | `-0.01em` | Tên màn chơi, tên NPC Quest |
| `subtitle-stage` | `24px / 20px` | `500` | `1.45` | `-0.015em` | Câu thoại chính trong Game Stage (`max-width: 42ch`) |
| `word-tile` | `16px / 15px` | `500` | `1.2` | `0` | Thẻ từ trong *Subtitle Scramble* |
| `ipa-inline` | `13.5px / 13px` | `500` | `1.4` | `0.01em` | Phiên âm IPA & giải mã nối âm (`--text-ipa`) |
| `body-default` | `14px / 14px` | `400` | `1.55` | `0` | Giải thích ngữ âm tiếng Việt, mô tả nhiệm vụ |
| `label-micro` | `11.5px / 11px` | `600` | `1.2` | `0.04em` | Nhãn CEFR (`B2`), tốc độ (`168 WPM`), phím tắt (`SPACE`) |

---

## 4. Không gian, Bo góc & Chuyển động (Layout, Radius & Motion)

### 4.1. Spacing & Radius Scale
- **Base grid:** `4px` (`4, 8, 12, 16, 20, 24, 32, 48, 64`).
- **Border Radius:**
  - `--radius-xs`: `4px` (Keycap phím tắt, thanh sóng âm)
  - `--radius-sm`: `8px` (Word Tile, Input, Nút nhỏ)
  - `--radius-md`: `12px` (GameCard, AudioPlayer bar, Panel phụ)
  - `--radius-lg`: `16px` (Game Stage container, Modal)
  - `--radius-pill`: `9999px` (ComboBadge, MicButton, Tag nối âm)
- **Tactile Surface Depth (Thay cho nền phẳng vô hồn):**
  - Card chính dùng viền trên hơi sáng hơn (`inset 0 1px 0 rgba(255,255,255,0.05)`) tạo cảm giác mặt kim loại/màn hình studio.
  - `WordTile` có gờ nhấn đáy (`0 2px 0 rgba(0,0,0,0.45)`) và lún `translateY(1.5px)` khi bấm xuống.

### 4.2. Motion Tokens (Chặt chẽ, không rườm rà)
- `--ease-snappy`: `cubic-bezier(0.2, 0, 0, 1)` — chuyển trạng thái nút, focus, mở panel (`120–180ms`).
- `--ease-spring-pop`: `cubic-bezier(0.34, 1.56, 0.64, 1)` — nhảy số Combo, đặt từ đúng vào slot (`180–240ms`).
- `--anim-wrong-shake`: rung ngang biên độ nhỏ (`±5px`, `220ms`) khi chọn nhầm từ nhiễu.
- **Accessibility:** Toàn bộ animation tự động chuyển sang fade nhanh / tắt dịch chuyển khi người dùng bật `@media (prefers-reduced-motion: reduce)`.

---

## 5. Đặc tả Bộ Component Cốt lõi (Core UI Library)

Tất cả các component dưới đây sẽ được dựng ở **Bước 2** trong `apps/web/src/core/ui/` (dùng chung cho mọi mini-game).

### 5.1. `AudioPlayer` & `AudioWaveform` (Trái tim của ứng dụng)
- **Cấu trúc:**
  - Nút Play/Pause tròn (`44x44px`, hiển thị ký hiệu phím `Space` nhỏ bên cạnh trên Desktop).
  - **Waveform Canvas/SVG:** 56–72 thanh dọc mảnh (`3px` rộng, bo tròn `2px`) sinh sẵn từ `media_clips.waveform_peaks` (hiển thị ngay `0ms` không cần đợi giải mã audio).
  - **3 màu lớp trên Waveform:**
    1. Chưa phát: `rgba(255, 255, 255, 0.16)`
    2. Đã phát (trái playhead): `--accent-primary` (`#38BDF8`)
    3. **Vùng nối âm (Connected Speech Highlight — hiện sau khi giải hoặc khi bật Hint):** Đánh dấu màu `--state-combo` (`#F59E0B`) kèm chú thích vị trí chính xác cụm nuốt âm.
  - Thanh điều khiển gọn bên phải: Nút **Replay (`R`)**, chọn tốc độ **`0.75x` / `1.0x` / `1.15x`** (phím `[` / `]`), và bộ đếm thời gian `02.4s / 06.1s` (`tabular-nums`).
- **Tương tác:** Click/kéo trực tiếp trên bất kỳ thanh sóng âm nào để tua tức thì đến đúng cụm nối âm cần nghe đi nghe lại.

### 5.2. `MicButton` & `LiveVoiceMeter` (Thu âm không độ trễ)
- **4 trạng thái rõ ràng:**
  1. `Idle`: Nút tròn `56–64px`, nền `--bg-surface-2`, viền `--border-default`, icon Micro rõ nét + gợi ý `[Giữ V để nói]` trên Desktop.
  2. `Recording`: Chuyển sang nền `--state-recording` (`#EF4444`), kích hoạt **2 vòng sóng đồng tâm phản ứng trực tiếp theo RMS volume từ micro thật** (`AnalyserNode`), hiển thị live bar 12 cột nhấp nhô theo giọng nói.
  3. `Processing`: Vòng spinner mảnh sắc nét quanh viền nút (`STT + Đánh giá`), hiển thị độ trễ thực tế sau khi xong nếu bật chế độ Debug.
  4. `Scored`: Phản hồi màu Emerald/Amber theo điểm nhịp điệu hoặc lượt nói NPC.
- **Cơ chế kích hoạt kép:** Hỗ trợ cả **Push-to-Talk** (giữ phím `V` hoặc giữ nút trên Mobile — cực kỳ hợp khi đối thoại NPC nhanh) và **Tap-to-Toggle** (nhấn 1 lần để nói câu Shadowing dài).

### 5.3. `WordTile` & `AnswerSlot` (Tactile Scramble & Sniper Tiles)
- **Anatomy của `WordTile`:**
  - Chiều cao tối thiểu `44px` (đạt chuẩn vùng chạm ngón tay Mobile).
  - Góc trên trái có chỉ số phím tắt mờ `1`, `2`, ..., `9` (ẩn trên cảm ứng) để gõ ghép câu siêu tốc trên Desktop.
  - Khi bấm chọn, tile bay mượt vào `AnswerSlot` (hoặc xuất hiện tức thì với spring scale `0.94 -> 1.0`).
- **Trạng thái đặc biệt sau khi kiểm tra:**
  - **Đúng:** Viền chuyển `--state-correct`, icon tick gọn.
  - **Từ nhiễu bị chọn nhầm:** Rung ngang `220ms`, chuyển `--state-wrong`, mở thẻ chú thích ngắn ngay dưới câu: ví dụ `weight /weɪt/ ≠ wait /weɪt/ (đồng âm — dựa vào ngữ cảnh)`.
  - **Hiệu ứng giải mã nối âm (Connected Speech Reveal):** Các từ thuộc cùng cụm nối âm tự động liên kết bằng đường cong nhỏ (`‿`) màu Amber kèm phiên âm nói thật bên dưới:
    > `what` ‿ `are` ‿ `you`  
    > `/ˈwʌɾəjə/` — *Flap-T + giảm âm*

### 5.4. `ComboBadge` & `TimerBar` (Nhịp độ Game)
- **`TimerBar`:** Thanh mảnh `3px` chạy dọc mép trên của khung Game Stage (không chiếm diện tích, không gây rối mắt). Chuyển màu mượt:
  - `100% -> 31%`: `--accent-primary` (`#38BDF8`)
  - `30% -> 16%`: `--state-combo` (`#F59E0B`)
  - `<= 15%`: `--state-wrong` (`#F43F5E`)
- **`ComboBadge`:** Pill gọn ở góc trên phải Game Stage: `[⚡ x7 COMBO]` dùng `--font-display` + `tabular-nums`, bật spring pop mỗi khi tăng chuỗi; nếu sai sẽ vỡ chuỗi gọn (fade sang màu xám trung tính, không gây ức chế).

### 5.5. `GameCard` (Thẻ chế độ chơi & Kho màn chơi)
- Cấu trúc tối đa **3 lớp thông tin** (không nhồi nhét):
  1. Hàng trên: Nhãn chế độ / CEFR (`B2 · 172 WPM`) + trạng thái (Mới / Cần ôn Boss / Đã thành thạo).
  2. Giữa: Tiêu đề clip hoặc tình huống NPC + nguồn trích dẫn (`The Social Network · 00:06`) + thẻ kỹ thuật ngữ âm (`Flap-T`, `Elision`).
  3. Đáy: Mini waveform preview tĩnh + nút `Chơi ngay` (hoặc điểm kỷ lục cá nhân).

---

## 6. Trải nghiệm Không độ trễ (Zero-Friction UX & Responsive Layout)

### 6.1. Bảng Phím tắt Toàn cục trên Web (Keyboard-First Ergonomics)

| Phím | Chức năng trong Game Stage | Ghi chú UX |
| :--- | :--- | :--- |
| `Space` | Phát / Dừng audio clip | Tự động ngăn cuộn trang khi đang ở trong màn chơi |
| `R` | Nghe lại câu hiện tại từ đầu (0.0s) | Ghi nhận `replay_count` âm thầm cho thuật toán FSRS |
| `[` / `]` | Giảm / Tăng tốc độ đọc (`0.75x` <-> `1.0x` <-> `1.15x`) | Không làm méo cao độ giọng (`preservesPitch = true`) |
| `1` – `9` | Chọn nhanh Word Tile tương ứng (*Subtitle Scramble*) | Hoặc chọn đáp án nối âm (*Connected Speech Sniper*) |
| `Backspace` | Trả lại từ cuối vừa ghép về khay chọn | Nhấn `Shift + Backspace` để xóa toàn bộ câu đang ghép |
| `Enter` | Kiểm tra đáp án -> Nhấn `Enter` lần 2 để sang câu tiếp theo | Duy trì vòng lặp chơi liên tục không cần cầm chuột |
| `V` | Giữ để thu âm (Push-to-Talk) / Nhấn nhanh để toggle (*Shadowing / NPC*) | Có chỉ báo âm thanh "bíp" cực nhỏ (`soft click`) khi bắt đầu/kết thúc |
| `H` | Xem 1 gợi ý ngữ âm (ví dụ hiện IPA vùng nối âm) | Giảm nhẹ hệ số Combo nhưng không làm gãy mạch học |
| `Esc` | Tạm dừng / Thoát màn chơi | Hiện xác nhận ngắn nếu đang giữa phiên Boss Fight |

> **Hiển thị trực quan:** Một `ShortcutBar` siêu mảnh nằm ở đáy khung chơi Desktop, tự ẩn hoàn toàn trên thiết bị cảm ứng (`@media (pointer: coarse)`).

### 6.2. Bố cục Responsive (Desktop vs Mobile-First Game Stage)

#### A. Desktop (`>= 1024px`)
- **Chế độ Duyệt (Dashboard / Kho màn chơi / Hồ sơ):**
  - Left Rail cố định `232px` (kiểu Linear: Logo gọn, 4 mục điều hướng chính, thẻ Daily Goal & Streak ở chân rail, nút chuyển Dark/Light Mode).
  - Nội dung chính căn tối đa `1120px`, thoáng rộng, tối đa 2–3 cột card.
- **Chế độ Chơi Game (`/play/[mode]/[id]` — Focus Mode):**
  - Tự động **ẩn Left Rail**, chỉ giữ 1 Top Bar siêu gọn (`48px`): Nút thoát (`Esc`), Tiến độ câu (`3 / 8`), `ComboBadge`, và điểm phiên chơi.
  - Sân khấu chơi nằm giữa (`max-width: 740px`), đặt `TimerBar` dính sát cạnh trên.

#### B. Mobile (`< 768px` — Mobile-First Ergonomics)
- **Màn hình chính:** Bottom Navigation Bar 4 tab cố định (cao `60px` + `env(safe-area-inset-bottom)`): `Hôm nay`, `Kho chơi`, `Boss`, `Tiến độ`.
- **Màn hình Chơi Game (Bố cục Thumb-Zone 45/55):**
  - **45% nửa trên (Vùng nhìn & nghe):** Top Progress + `TimerBar` -> `AudioWaveform` gọn -> Khung câu thoại / `AnswerSlot` (luôn nhìn thấy toàn bộ câu mà không bị bàn phím ảo hay tay che khuất).
  - **55% nửa dưới (Vùng ngón cái thao tác 1 tay):** Khay `WordTile` dạng flex-wrap kích thước chạm `>= 44px` (hoặc nút `MicButton` cỡ lớn ở giữa) + nút chính **Kiểm tra / Tiếp tục** cố định sát mép dưới.

---

## 7. Cấu trúc Đồng bộ Design Tokens (Web CSS <-> Flutter Mobile)

Để Giai đoạn 2 mở rộng sang Flutter không bị lệch giao diện, mọi giá trị màu, font, bo góc, spacing đều xuất phát từ `packages/tokens/src/tokens.json`:

```json
{
  "color": {
    "dark": {
      "bgCanvas": "#0B0D10",
      "bgSurface1": "#12151B",
      "bgSurface2": "#191D26",
      "textPrimary": "#F3F5F8",
      "textIpa": "#7DD3FC",
      "accentPrimary": "#38BDF8",
      "stateCorrect": "#22C55E",
      "stateWrong": "#F43F5E",
      "stateCombo": "#F59E0B",
      "stateRecording": "#EF4444"
    },
    "light": {
      "bgCanvas": "#F7F8FA",
      "bgSurface1": "#FFFFFF",
      "bgSurface2": "#EFF2F6",
      "textPrimary": "#0F172A",
      "textIpa": "#0369A1",
      "accentPrimary": "#0284C7",
      "stateCorrect": "#16A34A",
      "stateWrong": "#E11D48",
      "stateCombo": "#D97706",
      "stateRecording": "#DC2626"
    }
  },
  "radius": { "xs": 4, "sm": 8, "md": 12, "lg": 16, "pill": 9999 },
  "motion": { "fastMs": 120, "normalMs": 180, "emphasisMs": 260 }
}
```

Script `packages/tokens/scripts/build-tokens.ts` sẽ tự động sinh:
1. `packages/tokens/dist/tokens.css` -> import trực tiếp vào `apps/web/src/app/globals.css`.
2. `packages/tokens/dist/app_tokens.dart` -> dùng cho `ThemeExtension<AppTokens>` trong `apps/mobile` (Flutter).

---

## 8. Checklist Kiểm duyệt trước khi sang Bước 2

- [ ] **Tech Stack:** Xác nhận chọn **Phương án A** (Monorepo `Next.js` Web/PWA + `Hono` API + `Supabase/Drizzle` + `Flutter` ở Giai đoạn 2) hay muốn điều chỉnh?
- [ ] **Màn chơi mẫu ở Bước 3:** Ưu tiên làm hoàn chỉnh **Subtitle Scramble** (kèm giải mã nối âm IPA & từ nhiễu nghe gần giống) hay **Connected Speech Sniper** trước?
- [ ] **Bảng màu & Thẩm mỹ:** Hài lòng với tông **Obsidian Dark + Glacial Cyan (Audio) + Studio Amber (Combo) + Emerald/Vermilion** (không dùng tím neon)?
