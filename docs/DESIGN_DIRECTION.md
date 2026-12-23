# Design Direction

> **Guiding Aesthetic Principle:** GestuMotion must feel like a **precision motion laboratory & optical instrument**, not a generic AI SaaS dashboard or cyberpunk neon demo.

## 1. Audience & Core Journey Framing
- **Audience:** Creative technologists, HCI engineers, educators, presenters, and accessibility evaluators.
- **Core Journey:** Land calmly → understand local privacy → grant camera → see precise landmark response → launch an experience (Canvas / 3D / Studio) → customize or inspect diagnostics.

## 2. Three Visual Directions Explored

| Criterion | Direction A: "Paper Lab" (Light Editorial) | **Direction B: "Optical Bench" (Selected)** | Direction C: "Kinetic Studio" (High-Contrast Mono) |
|---|---|---|---|
| **Atmosphere** | Off-white drafting paper, hairline ink, blueprint accents | Warm-neutral dark charcoal optical surface, crisp white ink, calibrated vermilion-amber signal | Pure black/white brutalist Swiss grid |
| **Camera / 3D Contrast** | Poor — dark webcam shadows and 3D lighting fight bright UI chrome | **Excellent** — matte charcoal frames webcam feeds and 3D scenes naturally | Good, but overly harsh on eyes in long sessions |
| **Spatial / Instrument Feel** | Academic notebook | **Motion capture lab / camera viewfinder / audio-visual hardware** | Graphic poster |
| **Distinctiveness vs AI Clichés** | High | **Very High** (avoids purple/blue gradients & neon glow entirely) | High, but cold/unapproachable |
| **Accessibility (WCAG 2.2 AA)** | Easy light-mode contrast | Easy calibrated contrast (≥ 4.5:1 text, ≥ 3:1 controls) | High contrast, risk of halation |

## 3. Selected Direction: **Optical Bench**

**Why Optical Bench wins:**
1. **Functional honesty:** Real-time video, skeletal overlays, and 3D viewports look sharpest and cause the least eye fatigue against a **matte warm-charcoal ground (`#111214`)**, never pure `#000000`.
2. **Instrument warmth:** Using a **calibrated vermilion-amber accent (`#E85D3F`)** paired with **optical teal (`#2FA89B`)** evokes physical camera shutters, optical reticles, and studio tally lights—completely distinct from generic purple/blue AI gradients.
3. **Meaningful visual motifs (limited to 3):**
   - **Precision Hairlines (`1px solid #2C3038`):** Define structural zones like viewfinder guides without heavy card shadows.
   - **Landmark Vectors & Reticles:** Only drawn where live tracking data exists (never fake decoration).
   - **Tally Status Signal:** Single subtle indicator showing camera/inference live state (`#E85D3F` active recording/camera, `#2FA89B` tracking locked, `#D99B26` low confidence).

## 4. Anti-Generic Audit Checklist
- [x] No purple/blue AI gradients anywhere.
- [x] No neon glow or blurred glassmorphism cards over blobs.
- [x] No repetitive SaaS card grids or pill-badge spam.
- [x] No fake animated backgrounds or unrelated floating particles.
- [x] No generic "Hero + 3 feature cards + CTA" SaaS landing layout.
- [x] Workspace prioritizes the **live interactive canvas**, with controls tucked into slim calibrated side/bottom rails.
- [x] Maximum 2 font families (`Space Grotesk` + `JetBrains Mono`).
