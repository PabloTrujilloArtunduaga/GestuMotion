# Frontend Skills Guide

This document records the **actual validation status** of the five required agent skills and maps each skill to its exact workflow during the future implementation phase.

## 1. Validation Status (Checked 2026-12-20)

> **Honesty Disclosure:** None of the five external skills are currently installed in the local agent environment (`/home/pablo/.gemini/config/skills/` contains only `reverse-engineer-anything`). Their remote `SKILL.md` sources **were** fetched and read directly from GitHub to inform this specification. Per project rules, no global agent configuration was modified without permission.

| # | Skill | Source Repository | Remote `SKILL.md` Verified | Local Install Status | Mode |
|---|---|---|---|---|---|
| 1 | `frontend-design` | `anthropics/skills` | Yes (9,363 B) | **Not installed locally** | Mandatory design/implementation |
| 2 | `improve-animations` | `emilkowalski/skills` | Yes (8,731 B) | **Not installed locally** | Read-only advisory audit |
| 3 | `find-animation-opportunities` | `emilkowalski/skills` | Yes (9,854 B) | **Not installed locally** | Read-only proposal |
| 4 | `accessibility` | `addyosmani/web-quality-skills` | Yes (14,265 B, MIT) | **Not installed locally** | Audit + implementation guide |
| 5 | `web-quality-audit` (+ `performance`, `core-web-vitals`, `best-practices`) | `addyosmani/web-quality-skills` | Yes (all 4 verified, MIT) | **Not installed locally** | Quality verification |

## 2. Recommended Project-Local Installation (Run Before Implementation Phase)

Once approved by the user, check `npx skills` CLI (verified installed: `v1.11.0`) and prefer project-local installation:
```bash
# Example commands — review flags before running so global config is not silently altered
npx skills add addyosmani/web-quality-skills
npx skills add emilkowalski/skills
# For anthropics/skills (frontend-design), install via supported agent command or vendor SKILL.md locally
```

## 3. Execution Matrix (Future Implementation Phase)

| Development Activity | Required Skill | Concrete Deliverable / Action |
|---|---|---|
| Visual concept & design tokens | `frontend-design` | Validate *Optical Bench* palette, typography, anti-generic critique |
| Frontend UI implementation | `frontend-design` | Review built screens against design system; refine spacing & hierarchy |
| Animation discovery | `find-animation-opportunities` | Audit bare UI states; specify exact curves/durations; reject gratuitous motion |
| Motion review & planning | `improve-animations` | Audit implemented CSS/canvas motion; produce prioritized fix plan |
| Accessibility implementation | `accessibility` | WCAG 2.2 AA checklist, keyboard, focus, contrast, screen reader audit |
| Performance optimization | `performance`, `core-web-vitals` | Measure LCP/INP/CLS, worker overhead, memory leaks, bundle splits |
| Final quality verification | `web-quality-audit`, `best-practices` | Full Lighthouse/Playwright evidence-led audit before V1 release |

## 4. Fallback If a Skill Is Unavailable
If a skill cannot be installed in a future environment, the engineer must follow the documented checklists in [DESIGN_DIRECTION.md](DESIGN_DIRECTION.md), [MOTION_DESIGN.md](MOTION_DESIGN.md), [ACCESSIBILITY.md](ACCESSIBILITY.md), and [PERFORMANCE_STRATEGY.md](PERFORMANCE_STRATEGY.md) and record explicitly that automated skill invocation was unavailable.

**Phase 7 record:** `npx skills find web-quality-audit` found `addyosmani/web-quality-skills@web-quality-audit`, but no skill was installed without user approval. The upstream `web-quality-audit`, `best-practices`, and `core-web-vitals` `SKILL.md` files were read from GitHub and applied manually with Lighthouse CLI, `npm audit`, header checks, and `npm run test:production`.
