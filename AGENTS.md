# EchoFlow (`English_learn`) — Agent Workspace Guide

## Core Architecture & Design References
- System architecture, tech stack, DB schema, and AI provider ports: `ARCHITECTURE.md`
- Visual design tokens, typography, components, and zero-friction UX: `DESIGN_SYSTEM.md`
- Locked Design System & architecture guardrails: `.agents/rules/design-tokens.md`

## Installed Workspace Skills (`.agents/skills/`)
- `vercel-react-best-practices` — React/Next.js performance & rendering patterns
- `vercel-composition-patterns` — Scalable React 19 compound component architecture
- `web-design-guidelines` — Accessibility, UX, and Web Interface Guidelines audits
- `emil-design-eng` — Tactile micro-interactions, easing curves, and knowing when not to animate
- `impeccable` — Anti-slop UI critique, audit, polish, and hardening

## Common Commands
- Build cross-platform tokens (CSS + Flutter Dart): `pnpm tokens:build`
- Run domain unit tests (FSRS-5 & Subtitle Scramble): `pnpm test`
- Run strict TypeScript check across all workspaces: `pnpm typecheck`
- Build production Next.js app: `pnpm build`
- Prepare standalone Cloud Run bundle: `node scripts/prepare-standalone.mjs`
