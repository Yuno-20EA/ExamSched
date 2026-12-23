---
name: ExamSched-Academic-Minimal
version: 1.0.0
reference: awesome-design-md/vercel (refined for Academic & Combinatorial Optimization Dashboard)
description: High-contrast, minimal academic data dashboard design system for ExamSched (Đề tài 20 – VJU-VNU), emphasizing crisp tabular numbers, conflict-graph clarity, and zero visual clutter.
---

# ExamSched Design System (`DESIGN.md`)

## 1. Design Philosophy
- **Academic & High-Contrast Minimalism:** Inspired by Vercel's stark `#171717` ink on `#ffffff` canvas with hairline `#ebebeb` borders. Every pixel serves data legibility: exam schedules, conflict graphs $G=(M,E)$, optimality certificates ($LB, UB, \text{gap}$), and Min-Cut room-capacity diagnostics.
- **1-Accent Discipline:** Reserve `#0070f3` (primary link/action) and `#bf4520` (editorial focal/conflict alert) for key states. Avoid decorative gradients in data tables and graphs.
- **Tabular Precision:** All numerical metrics (durations, $\chi(G)$, $\chi_f(G)$, gap %, runtime ms) MUST use `font-variant-numeric: tabular-nums` with `Geist Mono` / `JetBrains Mono`.

## 2. Color Tokens
```yaml
colors:
  canvas: "#ffffff"
  canvas-soft: "#fafafa"
  canvas-elevated: "#f5f5f5"
  ink-primary: "#171717"
  ink-secondary: "#4d4d4d"
  ink-muted: "#737373"
  hairline: "#ebebeb"
  hairline-strong: "#d4d4d4"
  accent-primary: "#0070f3"
  accent-primary-soft: "#eff6ff"
  accent-focal: "#bf4520"
  accent-focal-soft: "#fff1ed"
  status-optimal: "#16a34a"
  status-optimal-soft: "#f0fdf4"
  status-warning: "#d97706"
  status-warning-soft: "#fffbeb"
  status-conflict: "#dc2626"
  status-conflict-soft: "#fef2f2"
```

## 3. Typography
- **UI & Headings:** `Geist`, `Inter`, `system-ui`, `-apple-system`, `sans-serif`
  - `display-lg`: `28px` / `600` / `-0.03em`
  - `heading-md`: `18px` / `600` / `-0.02em`
  - `body-sm`: `14px` / `400` / `20px`
- **Data, Proofs & Metrics:** `Geist Mono`, `JetBrains Mono`, `ui-monospace`, `monospace`
  - `metric-lg`: `24px` / `600` / `tabular-nums`
  - `caption-mono`: `12px` / `400` / `16px`

## 4. Layout & Components
- **Grid & Spacing:** 4px base unit (`4, 8, 12, 16, 24, 32`).
- **Cards & Panels:** `1px solid #ebebeb`, `border-radius: 8px`, flat surface (`box-shadow: none` by default; subtle `0 1px 2px rgba(0,0,0,0.04)` on interactive popovers).
- **Data Tables (Timetables, Room Allocation, Benchmarks):**
  - Sticky header (`#fafafa`), `1px solid #ebebeb` row dividers, compact `36px` row height, monospace IDs and numeric columns right-aligned.
- **Graph & Min-Cut Visualizer:**
  - Conflict edges: `#d4d4d4` normal, `#dc2626` active Kempe/conflict violation, `#bf4520` Min-Cut bottleneck edge.
  - Optimality Badge: Displays `LB`, `UB`, `Gap (%)`, and 3-tier conclusion status (`Exact`, `Certified Heuristic`, `Empirical`).

## 5. Craft Floor & Anti-Slop Rules (`hallmark` + `taste-skill` + `impeccable`)
Synced with `.agent/skills/{hallmark,taste-skill,impeccable}/SKILL.md` — binding on every UI edit:
- **Tokens Only:** Every colour and `font-family` must resolve from `:root` theme tokens (`--canvas`, `--ink-*`, `--accent-*`, `--slot-0..7`); zero literal hex codes or hardcoded `font-family` outside the token block.
- **Motion & Containment:** Never use `transition: all`; never animate `width`/`height`/`top`/`left` (use `transform` & `opacity` only); set `overflow-x: clip` on `html`/`body`; wrap animations in `prefers-reduced-motion: reduce`; instant `:focus-visible` outline on every control.
- **Typography & Copy:** Plain Vietnamese copy, sentence case (no tracked uppercase eyebrows/labels, no middle-dot `·` meta strings, no arrows glued to links, no emoji icons — use clean single-color SVG icons). Keep display headings `overflow-wrap: break-word; min-width: 0`.
- **Dashboard Discipline (`Operate` mode):** Start inside the task, pair every metric/answer with evidence, reconcile totals after filtering, zero card-inside-card nesting, zero decorative glow/status dots, and keep the container capped & centred on wide screens (1920px).
- **Pre-Ship Verification Gates:** Run `sloplint.mjs --render` (Hallmark), `look.mjs` (Taste-Skill), and `impeccable` `audit`/`polish` at both desktop (`1280×800`) and mobile (`390×844`) viewports; confirm all 5 Studio Glass lighting presets maintain AA contrast.
