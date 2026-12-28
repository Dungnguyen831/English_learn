---
trigger: always_on
description: Locks EchoFlow UI design tokens, aesthetic direction, typography, accessibility, and Clean Architecture boundaries across all external UI/design skills.
---

# EchoFlow Design System & Architecture Lock Rule

When using any external UI, motion, or frontend skill (`impeccable`, `emil-design-eng`, `web-design-guidelines`, `vercel-react-best-practices`, `vercel-composition-patterns`), **never override** the project's canonical design system or architecture documented in `DESIGN_SYSTEM.md` and `ARCHITECTURE.md`.

## 1. Single Source of Truth for Design Tokens
- Every color, surface, border, radius, spacing, and motion value MUST come from `packages/tokens/src/tokens.json` (compiled to `packages/tokens/dist/tokens.css` for Web and `packages/tokens/dist/app_tokens.dart` for Phase 2 Flutter via `pnpm tokens:build`).
- Never hardcode arbitrary hex colors, Tailwind utility classes, or inline magic spacing/colors in `apps/web/src/`. Use Vanilla CSS Modules with `var(--...)` CSS custom properties.

## 2. Locked Aesthetic Direction (Studio-Grade Gamified Minimalism)
- **Default Theme:** Dark Mode Obsidian Studio (`--bg-canvas: #0B0D10`, `--bg-surface-1: #12151B`, `--bg-surface-2: #191D26`), with full Light Mode parity (`:root[data-theme="light"]`).
- **Semantic Accents (do not replace):**
  - Audio / Focus / Primary CTA: Glacial Cyan (`--accent-primary: #38BDF8` dark / `#0284C7` light)
  - Correct: Emerald (`--state-correct: #22C55E`)
  - Wrong / Distractor Trap: Vermilion (`--state-wrong: #F43F5E`)
  - Combo / Connected Speech Highlight: Studio Amber (`--state-combo: #F59E0B` -> Tangerine `#F97316` -> Solar Gold `#EAB308`)
  - Recording (Mic): Studio Red (`--state-recording: #EF4444`)
- **Strict Anti-Patterns (FORBIDDEN):**
  - No purple/violet accents or purple gradients on dark backgrounds.
  - No glowing neon borders, gradient text headlines, grid/particle backgrounds, or over-nested cards (> 2 levels).
  - Never convey game state (correct/wrong/recording) by color alone; always pair with an icon or text label.

## 3. Typography, IPA & Motion Ergonomics
- Keep the locked font stack: `Inter` (`--font-inter`) for UI/subtitles, `Space Grotesk` (`--font-display`) for headings/scores/combo, and `JetBrains Mono` + `Noto Sans` fallback (`--font-mono`, `--font-noto-ipa`) for IPA (`/ˈwʌɾəjə/`), timers, and keycaps.
- Always apply `font-variant-numeric: tabular-nums` to clocks, scores, XP, WPM, and combo counters.
- Respect Zero-Friction Keyboard Shortcuts (`Space`, `R`, `[`, `]`, `1–9`, `Backspace`, `H`, `Enter`, `V`, `Esc`, `?`) and never add slow decorative animations that delay rapid keyboard input (`<= 180ms` for tactile feedback, compositor-only `transform`/`opacity`, full `prefers-reduced-motion` support).
- Maintain Mobile 45/55 Thumb-Zone ergonomics in game stages (`min-block-size: 44px` touch targets, `dvh` viewport units, zero horizontal overflow at `390px`).

## 4. Architecture & Data Boundaries
- Keep `packages/domain` 100% pure TypeScript with zero React, Next.js, Firebase, or network I/O imports.
- Keep all AI/Media integrations behind port interfaces in `packages/domain/src/ports/ai-media.ports.ts` and `packages/ai-providers`.
- Keep user-facing UI copy focused on English learning (no tech-stack callouts such as database or cloud hosting names in headings/subtitles).
