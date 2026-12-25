import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../components/Button";
import { ScoreSparkline } from "../../components/ScoreSparkline";
import { CustomRuleTester } from "../../gesture/customRules";
import {
  ALL_GESTURES,
  COMBINATOR_GESTURES,
  FACE_GESTURES,
  GESTURE_LABELS,
  HAND_POSES,
  POSE_GESTURES,
} from "../../gesture/types";
import type { GestureId, HandPoseId, HandTrack } from "../../gesture/types";
import { ACTION_CATALOG, actionLabel, MAPPING_SCOPES } from "../../interaction/actions";
import { ActionMapper } from "../../interaction/actionMapper";
import type { MappingConflict } from "../../interaction/actionMapper";
import { useRuntime } from "../../state/runtimeContext";
import { useUiStore } from "../../state/store";
import {
  buildConfigBundle,
  downloadJson,
  parseConfigBundle,
  toActionMapping,
} from "../../storage/configBundle";
import { localStore } from "../../storage/localStore";
import { SCHEMA_VERSION } from "../../storage/types";
import type { GestureDefinition, GestureSample, StoredMapping } from "../../storage/types";

const CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];
const TIPS = new Set([4, 8, 12, 16, 20]);
const IDLE_CHECK_MS = 5000;
const MAX_RECORD_MS = 5000;

function pickHand(hands: readonly HandTrack[]): HandTrack | undefined {
  return hands.find((hand) => hand.handedness === "Right") ?? hands[0];
}

function labelForGesture(gestureId: string): string {
  return GESTURE_LABELS[gestureId as GestureId] ?? gestureId;
}

function modalityForGesture(gestureId: string): StoredMapping["modality"] {
  if ((FACE_GESTURES as readonly string[]).includes(gestureId)) return "face";
  if ((POSE_GESTURES as readonly string[]).includes(gestureId)) return "pose";
  if ((COMBINATOR_GESTURES as readonly string[]).includes(gestureId)) return "system";
  return "hand";
}

function scopeLabel(scope: string): string {
  return MAPPING_SCOPES.find((item) => item.id === scope)?.label ?? scope;
}

function conflictMessage(conflict: MappingConflict): string {
  if (conflict.kind === "duplicate-binding") {
    return `Conflict: ${labelForGesture(conflict.gestureId)} is already bound in ${scopeLabel(conflict.scope)}. Change the gesture or scope, or disable the existing mapping first.`;
  }
  return `Conflict: ${actionLabel(conflict.actionId)} is already bound in ${scopeLabel(conflict.scope)}. Only one gesture can use a destructive action in one scope.`;
}

function flattenWorld(hand: HandTrack): Float32Array {
  const out = new Float32Array(63);
  for (let i = 0; i < 21; i += 1) {
    const point = hand.world[i] ?? hand.landmarks[i];
    out[i * 3] = point?.x ?? 0;
    out[i * 3 + 1] = point?.y ?? 0;
    out[i * 3 + 2] = point?.z ?? 0;
  }
  return out;
}

interface RecordingState {
  start: number;
  lastSample: number;
  frames: Float32Array[];
  gestureId: string;
  label: string;
}

interface IdleCheckState {
  until: number;
  count: number;
  tester: CustomRuleTester;
}

/** Gesture Studio: local rule builder, landmark-only recorder, idle check, and mapping table. */
export default function GestureStudio() {
  const runtime = useRuntime();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ruleStatusRef = useRef<HTMLParagraphElement | null>(null);
  const recordStatusRef = useRef<HTMLSpanElement | null>(null);
  const idleStatusRef = useRef<HTMLSpanElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const gestureHistory = useUiStore((s) => s.gestureHistory);
  const activeGesture = useUiStore((s) => s.activeGesture);
  const persistenceNotice = useUiStore((s) => s.persistenceNotice);

  // Rule editor
  const [definitions, setDefinitions] = useState<GestureDefinition[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [baseGesture, setBaseGesture] = useState<HandPoseId>("pinch");
  const [enter, setEnter] = useState(0.65);
  const [exit, setExit] = useState(0.45);
  const [cooldownMs, setCooldownMs] = useState(150);
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [ruleNote, setRuleNote] = useState<string | null>(null);

  // Recording
  const [samples, setSamples] = useState<GestureSample[]>([]);
  const [recording, setRecording] = useState(false);
  const [sampleNote, setSampleNote] = useState<string | null>(null);
  const recordRef = useRef<RecordingState | null>(null);

  // Idle false-positive check
  const [idleRunning, setIdleRunning] = useState(false);
  const [idleResult, setIdleResult] = useState<string | null>(null);
  const idleCheckRef = useRef<IdleCheckState | null>(null);
  const idleTesterRef = useRef(new CustomRuleTester({ enter: 0.65, exit: 0.45, cooldownMs: 150 }));

  // Mapping table
  const [mappings, setMappings] = useState<StoredMapping[]>([]);
  const [mappingGesture, setMappingGesture] = useState("pinch");
  const [mappingAction, setMappingAction] = useState(ACTION_CATALOG[0].id);
  const [mappingScope, setMappingScope] = useState("*");
  const [mappingEnabled, setMappingEnabled] = useState(true);
  const [mappingError, setMappingError] = useState<string | null>(null);
  const [mappingNote, setMappingNote] = useState<string | null>(null);

  // JSON import / export
  const [bundleNote, setBundleNote] = useState<string | null>(null);
  const [bundleError, setBundleError] = useState<string | null>(null);

  const formRef = useRef({ baseGesture, enter, exit, cooldownMs, editingId });
  formRef.current = { baseGesture, enter, exit, cooldownMs, editingId };
  const liveTesterRef = useRef(new CustomRuleTester({ enter, exit, cooldownMs }));

  const refreshLists = useCallback(async () => {
    const [nextDefinitions, nextSamples, nextMappings] = await Promise.all([
      localStore.listDefinitions(),
      localStore.listSamples(),
      localStore.listMappings(),
    ]);
    setDefinitions([...nextDefinitions].sort((a, b) => b.updatedAt - a.updatedAt));
    setSamples([...nextSamples].sort((a, b) => b.createdAt - a.createdAt));
    setMappings(nextMappings);
  }, []);

  useEffect(() => {
    void refreshLists();
  }, [refreshLists]);

  const finishRecording = useCallback(() => {
    const rec = recordRef.current;
    recordRef.current = null;
    setRecording(false);
    if (!rec) return;
    if (rec.frames.length === 0) {
      setSampleNote("No hand landmarks were captured. Show a hand to the camera while recording.");
      return;
    }
    const durationMs = Math.min(MAX_RECORD_MS, Math.max(0, performance.now() - rec.start));
    const sample: GestureSample = {
      schemaVersion: SCHEMA_VERSION,
      id: `sample-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`,
      gestureId: rec.gestureId,
      modality: "hand",
      normalizedLandmarks: rec.frames,
      durationMs,
      createdAt: Date.now(),
    };
    void localStore.putSample(sample).then(async () => {
      await refreshLists();
      setSampleNote(`Saved ${rec.label}: ${rec.frames.length} frames, landmarks only.`);
    });
  }, [refreshLists]);

  const startRecording = () => {
    const form = formRef.current;
    const editing = form.editingId ? definitions.find((d) => d.id === form.editingId) : undefined;
    const gestureId = editing?.id ?? form.baseGesture;
    const label = editing?.name ?? labelForGesture(form.baseGesture);
    recordRef.current = {
      start: performance.now(),
      lastSample: 0,
      frames: [],
      gestureId,
      label,
    };
    setSampleNote(null);
    setRecording(true);
  };

  const startIdleCheck = () => {
    idleTesterRef.current.reset();
    idleTesterRef.current.setThresholds({
      enter: formRef.current.enter,
      exit: formRef.current.exit,
      cooldownMs: formRef.current.cooldownMs,
    });
    idleCheckRef.current = {
      until: performance.now() + IDLE_CHECK_MS,
      count: 0,
      tester: idleTesterRef.current,
    };
    setIdleResult(null);
    setIdleRunning(true);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let rafId = 0;

    const draw = (now: number) => {
      rafId = requestAnimationFrame(draw);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pw = Math.round(width * dpr);
      const ph = Math.round(height * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#111214";
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = "rgba(44, 48, 56, 0.6)";
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i += 1) {
        ctx.beginPath();
        ctx.moveTo((width / 4) * i, 0);
        ctx.lineTo((width / 4) * i, height);
        ctx.moveTo(0, (height / 4) * i);
        ctx.lineTo(width, (height / 4) * i);
        ctx.stroke();
      }

      const buffer = runtime.buffer;
      const mirror = useUiStore.getState().mirror;
      const hands = buffer.hands;
      const hand = pickHand(hands);

      if (hands.length === 0) {
        ctx.fillStyle = "#747c8a";
        ctx.font = '12px "JetBrains Mono", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("Awaiting hand landmarks", width / 2, height / 2);
        ctx.textAlign = "start";
      } else {
        const toPx = (p: { x: number; y: number }): [number, number] => [
          (mirror ? 1 - p.x : p.x) * width,
          p.y * height,
        ];
        for (const item of hands) {
          ctx.strokeStyle = "rgba(47, 168, 155, 0.85)";
          ctx.lineWidth = 1.5;
          ctx.lineCap = "round";
          for (const [a, b] of CONNECTIONS) {
            const pa = item.landmarks[a];
            const pb = item.landmarks[b];
            if (!pa || !pb) continue;
            const [ax, ay] = toPx(pa);
            const [bx, by] = toPx(pb);
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
            ctx.stroke();
          }
          for (let i = 0; i < item.landmarks.length; i += 1) {
            const [px, py] = toPx(item.landmarks[i]);
            ctx.beginPath();
            ctx.arc(px, py, TIPS.has(i) ? 3 : 2, 0, Math.PI * 2);
            ctx.fillStyle = i === 0 ? "#edeff2" : TIPS.has(i) ? "#e85d3f" : "#2fa89b";
            ctx.fill();
          }
        }
      }

      // Live rule evaluation against the current editor values.
      const form = formRef.current;
      let score = 0;
      for (const item of hands) {
        const value = item.scores[form.baseGesture] ?? 0;
        if (value > score) score = value;
      }
      const tester = liveTesterRef.current;
      tester.setThresholds({ enter: form.enter, exit: form.exit, cooldownMs: form.cooldownMs });
      const update = tester.evaluate(score, now);
      if (ruleStatusRef.current) {
        ruleStatusRef.current.textContent = `Rule test: ${update.active ? "ACTIVE" : "idle"} · score ${score.toFixed(2)} · enter ${form.enter.toFixed(2)} / exit ${form.exit.toFixed(2)}`;
      }

      // Landmark-only recorder.
      const rec = recordRef.current;
      if (rec) {
        if (hand && now - rec.lastSample >= 100 && rec.frames.length < 50) {
          rec.lastSample = now;
          rec.frames.push(flattenWorld(hand));
        }
        const elapsed = now - rec.start;
        if (recordStatusRef.current) {
          recordStatusRef.current.textContent = `Recording ${(elapsed / 1000).toFixed(1)} s · ${rec.frames.length} frames`;
        }
        if (elapsed >= MAX_RECORD_MS) finishRecording();
      }

      // Idle false-positive check.
      const check = idleCheckRef.current;
      if (check) {
        check.tester.setThresholds({ enter: form.enter, exit: form.exit, cooldownMs: form.cooldownMs });
        const result = check.tester.evaluate(score, now);
        if (result.started) check.count += 1;
        const remaining = Math.max(0, check.until - now);
        if (idleStatusRef.current) {
          idleStatusRef.current.textContent = `Idle check: ${(remaining / 1000).toFixed(1)} s · ${check.count} trigger(s)`;
        }
        if (now >= check.until) {
          idleCheckRef.current = null;
          setIdleRunning(false);
          setIdleResult(`Idle check result: ${check.count} false positive(s) in ${IDLE_CHECK_MS / 1000} s`);
          if (idleStatusRef.current) {
            idleStatusRef.current.textContent = `Idle check result: ${check.count} false positive(s) in ${IDLE_CHECK_MS / 1000} s`;
          }
        }
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [runtime, finishRecording]);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setBaseGesture("pinch");
    setEnter(0.65);
    setExit(0.45);
    setCooldownMs(150);
    setRuleError(null);
    setRuleNote(null);
  };

  const editRule = (definition: GestureDefinition) => {
    setEditingId(definition.id);
    setName(definition.name);
    setBaseGesture(definition.baseGesture as HandPoseId);
    setEnter(definition.thresholds.enter);
    setExit(definition.thresholds.exit);
    setCooldownMs(definition.thresholds.cooldownMs);
    setRuleError(null);
    setRuleNote(`Editing "${definition.name}".`);
  };

  const saveRule = async () => {
    const trimmed = name.trim();
    if (trimmed.length === 0) {
      setRuleError("Give the rule a name.");
      return;
    }
    if (enter <= exit) {
      setRuleError("Enter threshold must be higher than exit threshold.");
      return;
    }
    if (!(HAND_POSES as readonly string[]).includes(baseGesture)) {
      setRuleError("Choose a base hand gesture.");
      return;
    }
    const now = Date.now();
    const existing = editingId ? definitions.find((d) => d.id === editingId) : undefined;
    const definition: GestureDefinition = {
      schemaVersion: SCHEMA_VERSION,
      id: existing?.id ?? `rule-${now.toString(36)}`,
      name: trimmed.slice(0, 60),
      modality: "hand",
      baseGesture,
      thresholds: { enter, exit, cooldownMs },
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await localStore.putDefinition(definition);
    await refreshLists();
    setEditingId(definition.id);
    setRuleError(null);
    setRuleNote(existing ? "Rule updated in local storage." : "Rule saved in local storage.");
  };

  const deleteRule = async (id: string) => {
    await localStore.deleteDefinition(id);
    await refreshLists();
    if (editingId === id) resetForm();
    setRuleNote("Rule deleted.");
  };

  const deleteSample = async (id: string) => {
    await localStore.deleteSample(id);
    await refreshLists();
    setSampleNote("Recording deleted.");
  };

  const addMapping = async () => {
    const mapping: StoredMapping = {
      schemaVersion: SCHEMA_VERSION,
      id: `map-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`,
      scope: mappingScope,
      gestureId: mappingGesture,
      modality: modalityForGesture(mappingGesture),
      actionId: mappingAction,
      enabled: mappingEnabled,
    };
    const next = [...mappings, mapping];
    const conflicts = new ActionMapper()
      .validate(next.map(toActionMapping))
      .filter((conflict) => conflict.mappingIds.includes(mapping.id));
    if (conflicts.length > 0) {
      setMappingError(conflictMessage(conflicts[0]));
      setMappingNote(null);
      return;
    }
    await localStore.putMapping(mapping);
    await refreshLists();
    await runtime.refreshActionMappings();
    setMappingError(null);
    setMappingNote("Mapping saved.");
  };

  const toggleMapping = async (mapping: StoredMapping, enabled: boolean) => {
    const next = mappings.map((item) =>
      item.id === mapping.id ? { ...item, enabled } : item,
    );
    if (enabled) {
      const conflicts = new ActionMapper()
        .validate(next.map(toActionMapping))
        .filter((conflict) => conflict.mappingIds.includes(mapping.id));
      if (conflicts.length > 0) {
        setMappingError(conflictMessage(conflicts[0]));
        setMappingNote(null);
        return;
      }
    }
    await localStore.putMapping({ ...mapping, enabled });
    await refreshLists();
    await runtime.refreshActionMappings();
    setMappingError(null);
    setMappingNote(enabled ? "Mapping enabled." : "Mapping disabled.");
  };

  const deleteMapping = async (id: string) => {
    await localStore.deleteMapping(id);
    await refreshLists();
    await runtime.refreshActionMappings();
    setMappingError(null);
    setMappingNote("Mapping deleted.");
  };

  const exportBundle = () => {
    const state = useUiStore.getState();
    const bundle = buildConfigBundle(
      {
        mirror: state.mirror,
        previewVisible: state.previewVisible,
        skeletonVisible: state.skeletonVisible,
        smoothingMinCutoff: state.smoothingMinCutoff,
        smoothingBeta: state.smoothingBeta,
        reducedMotion: state.reducedMotion,
        selectedDeviceId: state.selectedDeviceId,
        modalities: { face: state.modalities.face, pose: state.modalities.pose },
        accessibilityMode: state.accessibilityMode,
        dwellMs: state.dwellMs,
        headNavigation: state.headNavigation,
        offlineCache: state.offlineCache,
      },
      definitions,
      mappings,
    );
    downloadJson("gestumotion-config.json", bundle);
    setBundleError(null);
    setBundleNote("Configuration exported as JSON.");
  };

  const importBundleFile = async (file: File) => {
    let text: string;
    try {
      text = await file.text();
    } catch {
      setBundleError("The file could not be read.");
      setBundleNote(null);
      return;
    }
    const parsed = parseConfigBundle(text);
    if (!parsed.ok) {
      setBundleError(parsed.error);
      setBundleNote(null);
      return;
    }
    const { bundle } = parsed;
    await localStore.importConfig(bundle.gestureDefinitions, bundle.actionMappings);
    useUiStore.getState().applyPreferences(bundle.preferences);
    for (const modality of ["face", "pose"] as const) {
      if (useUiStore.getState().modalities[modality] !== bundle.preferences.modalities[modality]) {
        runtime.setModality(modality, bundle.preferences.modalities[modality]);
      }
    }
    await runtime.refreshActionMappings();
    await refreshLists();
    resetForm();
    setBundleError(null);
    setBundleNote(
      `Imported ${bundle.gestureDefinitions.length} rule(s) and ${bundle.actionMappings.length} mapping(s).`,
    );
  };

  return (
    <div className="view gesture-studio">
      <section className="dev-pane studio-view" aria-label="Rule test viewfinder">
        <div className="dev-pane__head">
          <span className="dev-pane__title">Test Viewfinder</span>
          <span className="gm-mono studio-live" role="status">
            {activeGesture ? `${labelForGesture(activeGesture.gestureId)} · ${activeGesture.state}` : "No active gesture"}
          </span>
        </div>
        <div className="dev-canvas-wrap">
          <canvas ref={canvasRef} aria-label="Live landmark viewfinder for testing rules" />
        </div>
        <div className="dev-pane__body studio-view__body">
          <p className="gm-mono studio-rule-status" ref={ruleStatusRef} role="status">
            Rule test: idle · score 0.00
          </p>
          <ScoreSparkline points={gestureHistory} enter={enter} exit={exit} />
          <div className="studio-check-row">
            <Button size="sm" onClick={startIdleCheck} disabled={idleRunning}>
              {idleRunning ? "Checking…" : "Run 5 s idle check"}
            </Button>
            <span className="gm-mono studio-check-status" ref={idleStatusRef}>
              {idleResult ?? (idleRunning ? "Idle check running…" : "Idle check not run")}
            </span>
          </div>
          <p className="dev-empty studio-tip">
            Rule tests use live scores for the selected base gesture. Enable the camera on Workspace,
            or play a fixture in the Developer Playground, to feed hand landmarks.
          </p>
          <hr className="gm-hairline" />
          <div className="studio-recorder">
            <div className="studio-check-row">
              <Button size="sm" variant={recording ? "secondary" : "primary"} onClick={recording ? finishRecording : startRecording}>
                {recording ? "Stop & save sample" : "Record 5 s sample"}
              </Button>
              <span className="gm-mono studio-check-status" ref={recordStatusRef}>
                {recording ? "Recording…" : "Landmarks only · no video"}
              </span>
            </div>
            {sampleNote ? <p className="studio-note">{sampleNote}</p> : null}
            {samples.length === 0 ? (
              <p className="dev-empty">No recordings yet.</p>
            ) : (
              <ul className="studio-list" aria-label="Landmark recordings">
                {samples.map((sample) => {
                  const rule = definitions.find((d) => d.id === sample.gestureId);
                  const label = rule?.name ?? labelForGesture(sample.gestureId);
                  return (
                    <li key={sample.id} className="studio-list__row">
                      <span>
                        <strong>{label}</strong>{" "}
                        <span className="gm-mono">
                          {sample.normalizedLandmarks.length} frames · {Math.round(sample.durationMs)} ms
                        </span>
                      </span>
                      <button
                        type="button"
                        className="dev-chip"
                        onClick={() => void deleteSample(sample.id)}
                        aria-label={`Delete recording ${label}`}
                      >
                        delete
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </section>

      <section className="studio-panel" aria-label="Gesture Studio editor">
        <div className="studio-panel__body">
          {persistenceNotice ? (
            <p className="studio-alert" role="status">
              {persistenceNotice}
            </p>
          ) : null}

          <section className="studio-section" aria-label="Rule editor">
            <h2 className="studio-section__title">Rule Editor</h2>
            <div className="studio-form-grid">
              <label className="studio-field">
                <span>Rule name</span>
                <input
                  className="studio-input"
                  aria-label="Rule name"
                  value={name}
                  maxLength={60}
                  placeholder="For example: Slow pinch"
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <label className="studio-field">
                <span>Base hand gesture</span>
                <select
                  className="dev-select studio-input"
                  aria-label="Base hand gesture"
                  value={baseGesture}
                  onChange={(event) => setBaseGesture(event.target.value as HandPoseId)}
                >
                  {HAND_POSES.map((id) => (
                    <option key={id} value={id}>
                      {GESTURE_LABELS[id]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="studio-field">
                <span>
                  Enter threshold <span className="gm-mono">{enter.toFixed(2)}</span>
                </span>
                <input
                  type="range"
                  min={0.3}
                  max={0.99}
                  step={0.01}
                  value={enter}
                  aria-label="Enter threshold"
                  onChange={(event) => setEnter(Number(event.target.value))}
                />
              </label>
              <label className="studio-field">
                <span>
                  Exit threshold <span className="gm-mono">{exit.toFixed(2)}</span>
                </span>
                <input
                  type="range"
                  min={0.05}
                  max={0.95}
                  step={0.01}
                  value={exit}
                  aria-label="Exit threshold"
                  onChange={(event) => setExit(Number(event.target.value))}
                />
              </label>
              <label className="studio-field">
                <span>
                  Cooldown <span className="gm-mono">{cooldownMs} ms</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={2000}
                  step={50}
                  value={cooldownMs}
                  aria-label="Cooldown"
                  onChange={(event) => setCooldownMs(Number(event.target.value))}
                />
              </label>
            </div>
            <div className="studio-actions">
              <Button size="sm" variant="primary" onClick={() => void saveRule()}>
                {editingId ? "Update Rule" : "Save Rule"}
              </Button>
              <Button size="sm" onClick={resetForm}>
                New Rule
              </Button>
            </div>
            {ruleError ? (
              <p className="studio-alert" role="alert">
                {ruleError}
              </p>
            ) : null}
            {ruleNote ? (
              <p className="studio-note" role="status">
                {ruleNote}
              </p>
            ) : null}

            {definitions.length === 0 ? (
              <p className="dev-empty">No saved rules yet.</p>
            ) : (
              <ul className="studio-list" aria-label="Saved gesture rules">
                {definitions.map((definition) => (
                  <li key={definition.id} className="studio-list__row">
                    <span>
                      <strong>{definition.name}</strong>{" "}
                      <span className="gm-mono">
                        {labelForGesture(definition.baseGesture)} · enter {definition.thresholds.enter.toFixed(2)} · exit{" "}
                        {definition.thresholds.exit.toFixed(2)} · {definition.thresholds.cooldownMs} ms
                      </span>
                    </span>
                    <span className="studio-row-actions">
                      <button
                        type="button"
                        className="dev-chip"
                        onClick={() => editRule(definition)}
                        aria-label={`Edit rule ${definition.name}`}
                      >
                        edit
                      </button>
                      <button
                        type="button"
                        className="dev-chip"
                        onClick={() => void deleteRule(definition.id)}
                        aria-label={`Delete rule ${definition.name}`}
                      >
                        delete
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="studio-section" aria-label="Mapping table">
            <h2 className="studio-section__title">Gesture → Action Mappings</h2>
            <div className="studio-form-grid studio-form-grid--mapping">
              <label className="studio-field">
                <span>Gesture</span>
                <select
                  className="dev-select studio-input"
                  aria-label="Mapping gesture"
                  value={mappingGesture}
                  onChange={(event) => setMappingGesture(event.target.value)}
                >
                  {ALL_GESTURES.map((id) => (
                    <option key={id} value={id}>
                      {GESTURE_LABELS[id]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="studio-field">
                <span>Action</span>
                <select
                  className="dev-select studio-input"
                  aria-label="Mapping action"
                  value={mappingAction}
                  onChange={(event) => setMappingAction(event.target.value)}
                >
                  {ACTION_CATALOG.map((action) => (
                    <option key={action.id} value={action.id}>
                      {action.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="studio-field">
                <span>Scope</span>
                <select
                  className="dev-select studio-input"
                  aria-label="Mapping scope"
                  value={mappingScope}
                  onChange={(event) => setMappingScope(event.target.value)}
                >
                  {MAPPING_SCOPES.map((scope) => (
                    <option key={scope.id} value={scope.id}>
                      {scope.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="studio-checkbox">
                <input
                  type="checkbox"
                  checked={mappingEnabled}
                  onChange={(event) => setMappingEnabled(event.target.checked)}
                />
                Enabled
              </label>
            </div>
            <div className="studio-actions">
              <Button size="sm" variant="primary" onClick={() => void addMapping()}>
                Add Mapping
              </Button>
            </div>
            {mappingError ? (
              <p className="studio-alert" role="alert">
                {mappingError}
              </p>
            ) : null}
            {mappingNote ? (
              <p className="studio-note" role="status">
                {mappingNote}
              </p>
            ) : null}
            {mappings.length === 0 ? (
              <p className="dev-empty">
                No mappings yet. Bind a gesture to an experience action here. Conflicting bindings
                are blocked before they are saved.
              </p>
            ) : (
              <table className="dev-table">
                <thead>
                  <tr>
                    <th scope="col">Gesture</th>
                    <th scope="col">Action</th>
                    <th scope="col">Scope</th>
                    <th scope="col">On</th>
                    <th scope="col">Remove</th>
                  </tr>
                </thead>
                <tbody>
                  {mappings.map((mapping) => (
                    <tr key={mapping.id}>
                      <td>{labelForGesture(mapping.gestureId)}</td>
                      <td>{actionLabel(mapping.actionId)}</td>
                      <td>{scopeLabel(mapping.scope)}</td>
                      <td>
                        <input
                          type="checkbox"
                          checked={mapping.enabled}
                          aria-label={`Enable mapping ${labelForGesture(mapping.gestureId)} to ${actionLabel(mapping.actionId)}`}
                          onChange={(event) => void toggleMapping(mapping, event.target.checked)}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="dev-chip"
                          onClick={() => void deleteMapping(mapping.id)}
                          aria-label={`Delete mapping ${labelForGesture(mapping.gestureId)} to ${actionLabel(mapping.actionId)}`}
                        >
                          delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="studio-section" aria-label="Configuration JSON">
            <h2 className="studio-section__title">Import / Export JSON</h2>
            <div className="studio-actions">
              <Button size="sm" onClick={exportBundle}>
                Export JSON
              </Button>
              <Button size="sm" onClick={() => fileInputRef.current?.click()}>
                Import JSON
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="gm-visually-hidden"
                aria-label="Import configuration JSON"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void importBundleFile(file);
                }}
              />
            </div>
            {bundleError ? (
              <p className="studio-alert" role="alert">
                {bundleError}
              </p>
            ) : null}
            {bundleNote ? (
              <p className="studio-note" role="status">
                {bundleNote}
              </p>
            ) : null}
            <p className="dev-empty studio-tip">
              Export includes preferences, rules, and mappings. Landmark recordings stay in this
              browser. Import validates the file before saving.
            </p>
          </section>
        </div>
      </section>
    </div>
  );
}
