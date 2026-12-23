# Problem Statement

GestuMotion investigates seven HCI problems (A–G). To avoid scope creep, each problem is classified as **Core Platform** or **Optional/Experimental Application**.

---

## Core Platform Problems

### Problem A: Dependence on Traditional Input Devices
- **Target Audience:** General desktop/laptop users, presenters, creative technologists, students.
- **Existing Pain Points:** Interaction is tightly coupled to keyboard, mouse, or trackpad; hands-busy workflows (cooking, lab work, sketching, presenting) break flow.
- **Proposed Solution:** Gesture-based navigation, selection, mode switching, and cursor control mapped through a configurable Interaction Engine.
- **Practical Use Cases:** Slide navigation, media pause/resume, hands-free zoom/pan, mode toggles.
- **Technical Feasibility:** **High** for discrete hand poses and pointing; **Medium** for sustained precision cursor control (arm fatigue).
- **Accessibility Limitations:** Not suitable for users unable to hold steady arm/hand positions; requires dwell/delay and pointer fallback.
- **Product Value:** Core foundation for all other GestuMotion modules.
- **Success Metrics:** Gesture trigger precision ≥ 92% on recorded test fixtures; false-positive rate < 2% over 5 min idle session; end-to-end latency < 120 ms on mid-range laptops.
- **Potential Risks:** Midas Touch problem (unintended activations while gesturing naturally), arm fatigue ("gorilla arm").

### Problem B: Digital Accessibility Barriers
- **Target Audience:** Users with temporary or permanent motor limitations affecting fine mouse/keyboard use, plus researchers evaluating alternative inputs.
- **Existing Pain Points:** Many web apps assume fine pinch/click accuracy or rapid keyboard shortcuts without configurable alternatives.
- **Proposed Solution:** Configurable multimodal input (hand pose, head orientation/tilt, blink/mouth triggers), adjustable sensitivity, activation delays (dwell), larger targets, and full keyboard/pointer parity.
- **Practical Use Cases:** Head-tilt scrolling, dwell-based selection, low-sensitivity pointer assist, reduced-motion workspace.
- **Technical Feasibility:** **Medium–High** for head orientation and simple dwell; **Low** as a universal medical assistive tool.
- **Accessibility Limitations:** **Explicit Disclaimer:** Gesture control is **not** suitable for every disability (e.g., tremors, cerebral palsy, limited neck mobility, visual impairments requiring screen readers, or low-light environments). Must always be paired with traditional input methods and validated through real user testing before any accessibility claim is made.
- **Product Value:** High social and engineering integrity; differentiates GestuMotion from demo-only apps.
- **Success Metrics:** 100% of core UI reachable via keyboard; WCAG 2.2 AA contrast & focus compliance; configurable dwell delay from 200 ms to 2000 ms.
- **Potential Risks:** Over-promising clinical suitability; camera fatigue; unintended triggers from involuntary movement.

### Problem C: Physical Contact Requirements
- **Target Audience:** Kiosks, makerspaces, workshops, classrooms, clean-bench environments.
- **Existing Pain Points:** Shared screens and keyboards accumulate grime or are inconvenient when wearing gloves or holding tools.
- **Proposed Solution:** Touch-free browser interaction for supported experiences using webcam hand/pose tracking.
- **Practical Use Cases:** Viewing 3D reference models, stepping through assembly instructions, controlling local presentation canvases.
- **Technical Feasibility:** **High** in controlled indoor lighting within 0.5–1.5 m of the camera.
- **Accessibility Limitations:** Requires line-of-sight to camera and adequate ambient lighting; fails in glare or strong backlighting.
- **Product Value:** Strong practical motivation for a zero-install, browser-only platform.
- **Success Metrics:** Reliable detection recovery within < 500 ms after hand leaves and re-enters frame.
- **Potential Risks:** Multi-person background interference (mitigated via primary-subject selection and `numHands` limits).

### Problem D: Limited Spatial Interaction
- **Target Audience:** 3D artists, designers, educators, hobbyists viewing GLB/GLTF models.
- **Existing Pain Points:** Orbiting, grabbing, rotating, and scaling 3D objects with a 2D mouse requires modifier keys and unintuitive axis switching.
- **Proposed Solution:** Pinch-to-grab, two-hand spread/pinch scaling, palm-driven rotation, and smooth release in the 3D Manipulation Studio.
- **Practical Use Cases:** Inspecting CAD/GLTF models, classroom anatomy/geometry demos, spatial prototyping.
- **Technical Feasibility:** **High** for relative 2D+scale manipulation; **Medium** for true 6-DoF depth (monocular RGB depth is estimated, not metric).
- **Accessibility Limitations:** Sustained two-hand elevation causes fatigue; must provide orbit/mouse and keyboard transforms.
- **Product Value:** Flagship showcase experience demonstrating GestuMotion's smoothing and state machine.
- **Success Metrics:** Stable grab retention (no flicker release while pinching), smooth 3D render ≥ 45 FPS on mid-range devices.
- **Potential Risks:** Depth ambiguity causing unintended Z jumps; gimbal lock if using naive Euler angles (mitigate with quaternions).

---

## Optional / Experimental Application Problems

### Problem E: Passive Learning Experiences *(Experimental / V1.5+)*
- **Target Audience:** Educators, STEM students, museum/exhibit builders.
- **Existing Pain Points:** Video-heavy and click-through lessons fail to engage kinesthetic learners.
- **Proposed Solution:** Interactive simulations driven by hand/body inputs built on the shared Experience Registry.
- **Practical Use Cases:** Manipulating 3D molecules, physics pendulum/vector sandboxes, posture-based math demos.
- **Technical Feasibility:** **High** once the core Interaction Engine and 3D Studio exist.
- **Accessibility Limitations:** Classroom devices often have weak integrated GPUs and low-end webcams.
- **Product Value:** Opens an educational adoption track without altering core architecture.
- **Success Metrics:** At least one reusable template experience loading in < 2 s after model warm-up.
- **Potential Risks:** Distracting novelty overshadowing learning objectives.

### Problem F: Creative Limitations *(V1 Creative Experience)*
- **Target Audience:** Digital artists, VJ/creative coders, students.
- **Existing Pain Points:** Expressive sketching and generative particle performance normally require tablets, MIDI controllers, or Leap Motion hardware.
- **Proposed Solution:** Air Canvas (smoothed air drawing with undo/export) and Motion Playground (gesture-driven particles and generative fields).
- **Practical Use Cases:** Quick gestural sketching, interactive visual performance, generative art exports.
- **Technical Feasibility:** **High** (verified across multiple reference repos).
- **Accessibility Limitations:** Precision line art is harder mid-air than with a stylus; provide smoothing slider and mouse/pointer drawing mode.
- **Product Value:** High visual distinctiveness and immediate "first-minute delight."
- **Success Metrics:** Stroke jitter reduced visibly via One Euro filter; canvas export (PNG) works 100% offline.
- **Potential Risks:** High GPU load when combining particle shaders and CV inference simultaneously.

### Problem G: Limited Motion-Based Gaming Experiences *(Experimental / Post-V1)*
- **Target Audience:** Casual players, indie web game developers.
- **Existing Pain Points:** Webcam games are scarce and rarely share a reliable, reusable gesture engine.
- **Proposed Solution:** Expose GestuMotion's typed interaction events and synthetic landmark test fixtures to build lightweight browser mini-games.
- **Practical Use Cases:** Catch/swipe reaction games, balance/tilt games, finger-count challenges.
- **Technical Feasibility:** **High** (validated by `open-source-hands`).
- **Accessibility Limitations:** Fast reflex games exclude users with slower motor response; offer speed/sensitivity modifiers.
- **Product Value:** Validates engine responsiveness and developer extensibility.
- **Success Metrics:** Engine reusable by a game module with zero direct `@mediapipe/tasks-vision` imports.
- **Potential Risks:** Scope dilution if games are prioritized before core workspace stability.
