# Experience Registry & Lifecycle

GestuMotion avoids building an overly complex runtime plugin sandbox. Instead, it uses a **simple, strictly typed `ExperienceRegistry`** with lazy dynamic imports (`import()`).

## 1. Experience Contract

```ts
export interface ExperienceDefinition {
  id: string;
  title: string;
  subtitle: string;
  category: "core" | "creative" | "spatial" | "accessibility" | "diagnostics" | "experimental";
  requiredModalities: Array<"hand" | "face" | "pose">;
  optionalModalities?: Array<"hand" | "face" | "pose">;
  requiresCamera: boolean; // false if full pointer/keyboard mode exists
  requiresWebGL: boolean;
  subscribedEvents: InteractionEventType[];
  defaultMappings: GestureActionMapping[];
  load: () => Promise<{ default: React.ComponentType<ExperienceRuntimeProps> }>;
}

export interface ExperienceRuntimeProps {
  eventBus: InteractionEventBus;
  trackingBuffer: TrackingBufferRef;
  settings: UserSettings;
  onStatusChange: (status: ExperienceStatus) => void;
}
```

## 2. Experience Lifecycle

```mermaid
stateDiagram-v2
    [*] --> REGISTERED
    REGISTERED --> LOADING: User selects experience
    LOADING --> MOUNTED: Chunk & required models ready
    LOADING --> ERROR: Chunk / WebGL failure
    MOUNTED --> ACTIVE: Camera running OR Fallback mode
    ACTIVE --> PAUSED: Tab hidden / User pauses
    PAUSED --> ACTIVE: Resume
    ACTIVE --> DISPOSING: Switch experience / Unmount
    DISPOSING --> REGISTERED: Cancel gestures, unsubscribe, free GPU buffers
    ERROR --> REGISTERED: Retry / Return to Workspace
```

## 3. Mandatory Cleanup Checklist on Unmount
Every experience **must**:
1. Unsubscribe all `InteractionEventBus` listeners.
2. Cancel any active `requestAnimationFrame` loop.
3. Dispose Three.js geometries, materials, textures, and HDR environments (when `requiresWebGL`).
4. Leave global `CameraManager` running only if the user opted to keep tracking active across views; release unused lazy vision models (`FaceLandmarker` / `PoseLandmarker`) after an idle grace period (e.g., 30 s) to reclaim memory.

## 4. Navigation Integration
The Experience Gallery renders directly from `ExperienceRegistry.list()`. Adding a future experience (e.g., a STEM simulation or motion game) requires only creating its folder under `src/experiences/<name>/` and registering one metadata entry.
