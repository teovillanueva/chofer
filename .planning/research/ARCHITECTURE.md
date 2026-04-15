# Architecture Patterns for PTY Management and Terminal Emulation

**Domain:** Terminal multiplexer with embedded PTY processes
**Researched:** 2026-04-15
**Confidence:** HIGH (based on openmux reference implementation analysis)

## Executive Summary

Terminal multiplexers with PTY management follow a layered architecture separating concerns: PTY process lifecycle (spawn/exit/destroy), terminal emulation (VT parsing/state management), UI rendering (reactive updates), and input forwarding. The key pattern extracted from openmux is **subscription-based state propagation** where PTY stdout drives emulator updates which notify UI subscribers through dirty-row optimization.

**Critical architectural insight:** PTY management is I/O-driven (async events from child processes) while terminal emulation is state-driven (synchronous VT parsing). The architecture must bridge these two worlds through an event subscription layer with careful resource cleanup using disposal patterns.

## Recommended Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                        TUI Layer (Solid.js)                         │
│  Components: ContentArea, TabBar, Terminal panes                    │
│  Pattern: Reactive signals, computed accessors, version counters    │
└────────────────┬────────────────────────────────────────────────────┘
                 │ subscriptions (onUpdate callbacks)
                 │ commands (write, resize, destroy)
                 v
┌─────────────────────────────────────────────────────────────────────┐
│                     Context Layer (State Management)                │
│  TerminalContext: PTY registry, subscriptions, lifecycle handlers   │
│  Pattern: Maps for O(1) lookup (ptyId→paneId, sessionId→mapping)   │
│  Caches: emulators (Map), scrollStates (Map), unsubscribeFns (Map) │
└────────────────┬────────────────────────────────────────────────────┘
                 │ bridge API calls
                 v
┌─────────────────────────────────────────────────────────────────────┐
│                    Service Layer (Business Logic)                   │
│  PtyService: create, write, resize, destroy, subscribe operations   │
│  Pattern: Error unions (Result | Error), no throws                  │
│  State: PtyState (Map<ptyId, InternalPtySession>)                  │
└────────────────┬────────────────────────────────────────────────────┘
                 │ spawns processes
                 │ reads/writes PTY streams
                 v
┌─────────────────────────────────────────────────────────────────────┐
│                     Terminal Emulation Layer                        │
│  ITerminalEmulator interface (abstraction)                          │
│  Implementations: GhosttyVTEmulator (native), ShimEmulator (remote) │
│  Pattern: write(data) → parse VT sequences → update grid state     │
│           getDirtyUpdate() → structural sharing for UI              │
└────────────────┬────────────────────────────────────────────────────┘
                 │ FFI bindings
                 v
┌─────────────────────────────────────────────────────────────────────┐
│                       Native Layer (PTY + VT)                       │
│  zig-pty: PTY spawning, I/O, resize (Zig FFI via Bun)             │
│  libghostty-vt: VT parsing, terminal state (Zig FFI via Bun)      │
│  Pattern: Async spawn, event-driven I/O (onData, onExit)          │
└─────────────────────────────────────────────────────────────────────┘
```

## Component Boundaries

### 1. PTY Service Layer

**Responsibility:** Manage PTY process lifecycle and coordinate terminal state

**Interface:**
```typescript
interface PtyService {
  // Lifecycle
  create(options: { cols, rows, cwd?, env? }): Promise<PtyId | PtySpawnError>
  destroy(id: PtyId): Promise<void>
  destroyAll(): Promise<void>

  // I/O
  write(id: PtyId, data: string): Promise<PtyNotFoundError | void>
  resize(id: PtyId, cols, rows, pixelWidth?, pixelHeight?): Promise<void>

  // State access
  getEmulator(id: PtyId): Promise<ITerminalEmulator | PtyNotFoundError>
  getScrollState(id: PtyId): Promise<ScrollState | PtyNotFoundError>
  setScrollOffset(id: PtyId, offset: number): Promise<void>

  // Subscriptions
  subscribe(id: PtyId, callback: (update) => void): Promise<() => void>
  onExit(id: PtyId, callback: (exitCode) => void): Promise<() => void>
  subscribeToTitle(id: PtyId, callback: (title) => void): Promise<() => void>
}
```

**State:**
- `Map<PtyId, InternalPtySession>` - Core registry
- Each session contains: `{ pty, emulator, scrollbackArchive, subscribers, exitCallbacks }`

**Communicates with:**
- Up: TerminalContext (via bridge API)
- Down: Native PTY bindings, ITerminalEmulator implementations

---

### 2. Terminal Context (Solid.js)

**Responsibility:** Bridge between reactive UI and PTY service, manage pane-to-PTY mapping

**Interface:**
```typescript
interface TerminalContextValue {
  // Lifecycle
  createPTY(paneId: string, cols, rows, cwd?): Promise<string>
  createPaneWithPTY(cwd?, title?): Promise<{paneId, ptyId} | null>
  destroyPTY(ptyId: string, options?: { skipPaneClose? }): void

  // I/O
  writeToFocused(data: string): void
  writeToPTY(ptyId: string, data: string): void
  resizePTY(ptyId, cols, rows, pixelWidth?, pixelHeight?): void

  // State access (cached)
  getEmulatorSync(ptyId: string): ITerminalEmulator | null
  getTerminalStateSync(ptyId: string): TerminalState | null
  getScrollState(ptyId: string): TerminalScrollState | undefined

  // Scroll operations
  scrollTerminal(ptyId, delta: number): void
  scrollToBottom(ptyId): void
  setScrollOffset(ptyId, offset: number): void

  // Metadata
  isInitialized: boolean
  getFocusedCwd(): Promise<string | null>
}
```

**State:**
- `ptyToPaneMap: Map<string, string>` - Current session mapping
- `sessionPtyMap: Map<sessionId, Map<paneId, ptyId>>` - Cross-session tracking
- `ptyToSessionMap: Map<ptyId, {sessionId, paneId}>` - Reverse index
- `ptyCaches: { emulators, scrollStates }` - Local caches for sync access
- `unsubscribeFns: Map<ptyId, () => void>` - Cleanup registry

**Communicates with:**
- Up: Components (via `useTerminal()` hook)
- Down: PtyService (via bridge functions)
- Side: LayoutContext (for pane operations), TitleContext (for title updates)

---

### 3. Terminal Emulator Interface

**Responsibility:** Abstract VT parsing and terminal state management

**Interface:**
```typescript
interface ITerminalEmulator {
  // Dimensions
  readonly cols: number
  readonly rows: number
  readonly isDisposed: boolean

  // Core operations
  write(data: string | Uint8Array): void  // Parse VT, update state
  resize(cols, rows): void
  reset(): void  // Clear state for reuse
  dispose(): void  // Free resources

  // State access (optimized for rendering)
  getDirtyUpdate(scrollState): DirtyTerminalUpdate  // Structural sharing
  getTerminalState(): TerminalState  // Full snapshot
  getCursor(): { x, y, visible }

  // Modes
  getCursorKeyMode(): 'normal' | 'application'
  isMouseTrackingEnabled(): boolean
  isAlternateScreen(): boolean
  getMode(mode: number): boolean

  // Scrollback
  getScrollbackLength(): number
  getScrollbackLine(offset: number): TerminalCell[] | null

  // Subscriptions
  onUpdate(callback: () => void): () => void
  onTitleChange(callback: (title) => void): () => void
  onModeChange(callback: (modes) => void): () => void

  // Optional: visibility gating
  setUpdateEnabled?(enabled: boolean): void
  refresh?(): void
}
```

**Key pattern: Dirty update optimization**
```typescript
interface DirtyTerminalUpdate {
  dirtyRows: Map<number, TerminalCell[]>  // Only changed rows
  cursor: { x, y, visible }
  scrollbackLength: number
  modes: TerminalModes
}
```

**Implementations:**
- `GhosttyVTEmulator` - Native libghostty-vt (local execution)
- `ShimEmulator` - Remote emulator over socket (detach/attach mode)
- `ArchivedTerminalEmulator` - Wrapper adding scrollback persistence

**Communicates with:**
- Up: PtyService (created by, subscribed to)
- Down: Native VT parser (libghostty-vt via FFI)

---

### 4. PTY Session Factory

**Responsibility:** Coordinate creation of all components for a new PTY session

**Pattern: Async initialization with resource cleanup**
```typescript
async function createSession(
  deps: SessionFactoryDeps,
  options: CreateSessionOptions
): Promise<{ id: PtyId; session: InternalPtySession } | PtySpawnError>
```

**Creation sequence:**
1. Generate unique PTY ID
2. Create terminal emulator (cols × rows, colors)
3. Create scrollback archive manager
4. Spawn PTY process (shell, cwd, env)
5. Wire up data pipeline: `pty.onData() → emulator.write() → subscribers`
6. Set up exit handler: `pty.onExit() → cleanup → notify`
7. Register subscriptions (title, update, mode changes)
8. Return session object

**Resource ownership:**
```typescript
interface InternalPtySession {
  id: PtyId
  pty: IPty  // Native PTY handle
  emulator: ITerminalEmulator  // VT parser/state
  scrollbackArchive: ScrollbackArchive  // Persistent history

  // Subscription registries
  unifiedSubscribers: Set<(update) => void>
  exitCallbacks: Set<(exitCode) => void>
  titleSubscribers: Set<(title) => void>

  // Cleanup handles
  kittyRelayDispose?: () => void  // Graphics passthrough

  // State
  cols, rows, pixelWidth, pixelHeight
  cwd: string
  shell: string
  closing: boolean
  scrollState: { viewportOffset, lastScrollbackLength }
}
```

---

### 5. Input Handler

**Responsibility:** Forward keyboard input to PTY with proper encoding

**Pattern: Stateless transformation**
```typescript
// Simple case (most input)
terminal.writeToPTY(ptyId, rawInput)

// Complex case (needs terminal modes)
const emulator = terminal.getEmulatorSync(ptyId)
const cursorKeyMode = emulator.getCursorKeyMode()
const kittyFlags = emulator.getKittyKeyboardFlags()
const encoded = encodeInput(key, { cursorKeyMode, kittyFlags })
terminal.writeToPTY(ptyId, encoded)
```

**Key considerations:**
- Arrow keys: Normal mode (`\x1b[A`) vs application mode (`\x1bOA`)
- Kitty keyboard protocol: Enhanced encoding with flags
- Mouse events: Track enable/disable state
- Paste bracketing: Wrap pasted text in `\x1b[200~...\x1b[201~`

---

### 6. TerminalView Component

**Responsibility:** Render terminal state to TUI using dirty updates

**Pattern: Subscription-driven rendering**
```typescript
function TerminalView(props: { ptyId: string, width, height }) {
  const [version, setVersion] = createSignal(0)
  const viewState = createTerminalViewState()

  // Subscribe to PTY updates
  setupUnifiedSubscription({
    getPtyId: () => props.ptyId,
    terminal,
    renderer,
    viewState,
    setVersion,  // Bump to trigger re-render
  })

  // Render using dirty update optimization
  const renderTerminal = createTerminalRenderer({
    viewState,  // Contains cached dirty update
    selection, copyMode, search, theme
  })

  return (
    <box
      style={{ width: props.width, height: props.height }}
      renderAfter={renderTerminal}  // Direct buffer rendering
    />
  )
}
```

**Update flow:**
1. PTY writes data → `pty.onData()`
2. Emulator parses → `emulator.write(data)`
3. State changes → `emulator.onUpdate()` fires
4. Subscriber receives event → calls `setVersion(v + 1)`
5. Solid.js detects signal change → queues re-render
6. `renderTerminal()` called → reads `viewState.dirtyUpdate`
7. Only changed rows written to buffer

---

## Data Flow

### PTY Creation Flow

```
User: "Add Agent" command
  ↓
CommandContext.executeCommand("add-agent")
  ↓
SessionContext.addAgent(sessionId, { type: "claude" })
  ↓
TerminalContext.createPaneWithPTY(cwd: session.path)
  ↓
PtyService.create({ cols: 80, rows: 24, cwd })
  ↓
createSession()
  ├→ createGhosttyVTEmulator(cols, rows, colors)
  ├→ spawnAsync(shell, args, { cwd, env })
  └→ wire pty.onData() → emulator.write()
  ↓
Return ptyId
  ↓
TerminalContext.ptyToPaneMap.set(ptyId, paneId)
  ↓
LayoutContext.setPanePty(paneId, ptyId)
  ↓
TerminalView mounts with ptyId prop
  ↓
setupUnifiedSubscription() subscribes to PTY updates
```

### Data Pipeline (PTY → UI)

```
Shell process writes to PTY
  ↓
zig-pty detects stdout
  ↓
pty.onData(chunk) fires
  ↓
createDataHandler processes chunk
  ├→ commandParser (extract CWD, shell commands)
  ├→ syncModeParser (DEC Mode 2026 handling)
  └→ emulator.write(chunk)  ← VT parsing happens here
  ↓
libghostty-vt updates terminal grid state
  ↓
emulator.onUpdate() fires
  ↓
InternalPtySession.unifiedSubscribers notified
  ↓
TerminalView subscription callback
  ↓
setVersion(v + 1)  ← Solid.js signal
  ↓
Solid.js detects change, queues render
  ↓
renderTerminal() called
  ↓
viewState.dirtyUpdate read (only changed rows)
  ↓
OpenTUI buffer write
  ↓
Host terminal updated
```

### Input Pipeline (UI → PTY)

```
User types 'npm test\n'
  ↓
OpenTUI captures stdin
  ↓
KeyboardContext handles input
  ├→ Is command palette open? → Route to palette
  ├→ Is prefix mode active? → Handle shortcuts
  └→ Otherwise → Forward to terminal
  ↓
TerminalContext.writeToFocused(rawInput)
  ↓
getFocusedPtyId() from LayoutContext
  ↓
(Optional) Encode input based on terminal modes
  ↓
PtyService.write(ptyId, data)
  ↓
InternalPtySession.pty.write(data)
  ↓
zig-pty writes to PTY stdin
  ↓
Shell receives input
```

### Cleanup Flow (PTY Exit)

```
Shell exits (Ctrl+D, 'exit', crash)
  ↓
zig-pty detects process exit
  ↓
pty.onExit(exitCode) fires
  ↓
Session exit callbacks invoked
  ↓
PtyService.destroy(ptyId)
  ↓
Cleanup sequence (LIFO order):
  1. Notify lifecycle subscribers
  2. Unsubscribe all update listeners
  3. Clear caches (emulator, scrollState)
  4. emulator.dispose() → free native resources
  5. pty.close() → close file descriptors
  6. scrollbackArchive.dispose() → persist history
  7. Remove from PtyState registry
  ↓
TerminalContext.handlePtyExit(ptyId, paneId)
  ↓
cleanupPty() removes mappings
  ↓
LayoutContext.closePaneById(paneId)
  ↓
TerminalView unmounts
  ↓
Subscription cleanup via SolidJS onCleanup
```

---

## Patterns to Follow

### Pattern 1: Error Unions (No Throws)

**What:** Functions return `Result | Error` unions instead of throwing

**When:** All service layer operations (I/O, spawn, not-found cases)

**Example:**
```typescript
async function createPTY(
  paneId: string,
  cols: number,
  rows: number,
  cwd?: string
): Promise<string> {
  const result = await createPtySession({ cols, rows, cwd })

  // Explicit error check
  if (result instanceof PtySpawnError) {
    console.error('Failed to create PTY:', result.message)
    return ''  // Empty string = failure
  }

  const ptyId = result
  // Continue with success path...
  return ptyId
}
```

**Why:** Makes error paths explicit, no hidden control flow, type-safe

---

### Pattern 2: Subscription Registry with Cleanup

**What:** Centralized registry for event subscriptions with guaranteed cleanup

**When:** Managing PTY update callbacks, exit handlers, title changes

**Example:**
```typescript
// In TerminalContext
const unsubscribeFns = new Map<string, () => void>()

async function createPTY(...) {
  // ... spawn PTY, create emulator ...

  // Subscribe and register cleanup
  const unsub = await subscribeToPtyWithCaches(
    ptyId,
    paneId,
    ptyCaches,
    handlePtyExit
  )
  unsubscribeFns.set(ptyId, unsub)

  return ptyId
}

function cleanupPty(ptyId: string) {
  // Guaranteed cleanup in reverse order
  const unsub = unsubscribeFns.get(ptyId)
  if (unsub) unsub()
  unsubscribeFns.delete(ptyId)
  clearPtyCaches(ptyId, ptyCaches)
  // ... other cleanup ...
}
```

---

### Pattern 3: Dirty Update Optimization

**What:** Only transmit changed rows from emulator to UI

**When:** Terminal rendering (high-frequency updates)

**Example:**
```typescript
interface DirtyTerminalUpdate {
  dirtyRows: Map<number, TerminalCell[]>  // row index → cells
  cursor: { x, y, visible }
  scrollbackLength: number
}

// In emulator
function getDirtyUpdate(scrollState): DirtyTerminalUpdate {
  const dirtyRows = new Map<number, TerminalCell[]>()

  for (let y = 0; y < this.rows; y++) {
    if (this.dirtyFlags[y]) {
      dirtyRows.set(y, this.getRow(y))
      this.dirtyFlags[y] = false  // Clear dirty flag
    }
  }

  return { dirtyRows, cursor: this.getCursor(), scrollbackLength }
}

// In renderer
function render(update: DirtyTerminalUpdate) {
  // Only update changed rows
  for (const [y, cells] of update.dirtyRows) {
    drawRow(y, cells)
  }
  drawCursor(update.cursor)
}
```

**Why:** Avoids full-screen redraws, critical for performance

---

### Pattern 4: Deferred Subscription Setup

**What:** Create PTY/emulator first, defer subscription setup to next frame

**When:** Creating new panes to avoid blocking render

**Example:**
```typescript
async function createPaneWithPTY(cwd?: string) {
  // 1. Create PTY first (async, expensive)
  const ptyId = await createPtySession({ cols, rows, cwd })

  // 2. Create pane with PTY already attached (SINGLE render)
  const paneId = newPaneWithPty(ptyId)

  // 3. Track mapping immediately
  ptyToPaneMap.set(ptyId, paneId)

  // 4. Defer subscription to next frame (non-blocking)
  deferMacrotask(async () => {
    if (!ptyToPaneMap.has(ptyId)) return  // Already cleaned up

    const unsub = await subscribeToPtyWithCaches(ptyId, paneId, caches)
    unsubscribeFns.set(ptyId, unsub)
  })

  return { paneId, ptyId }
}
```

**Why:** Spreads out work, prevents UI stutter when creating multiple panes

---

### Pattern 5: ITerminalEmulator Abstraction

**What:** Interface-based emulator access, no direct coupling to libghostty-vt

**When:** All terminal state access in UI layer

**Example:**
```typescript
interface ITerminalEmulator {
  write(data: string): void
  getDirtyUpdate(scrollState): DirtyTerminalUpdate
  onUpdate(callback: () => void): () => void
  // ... other methods
}

// Service layer creates concrete implementation
const emulator: ITerminalEmulator = createGhosttyVTEmulator(cols, rows, colors)

// UI layer uses abstraction
function TerminalView({ ptyId }) {
  const emulator = terminal.getEmulatorSync(ptyId)
  if (!emulator) return <LoadingSpinner />

  const update = emulator.getDirtyUpdate(scrollState)
  // No knowledge of libghostty-vt internals
}
```

**Why:** Enables alternative implementations (shim client, test mocks), cleaner boundaries

---

### Pattern 6: Resource Cleanup Stack

**What:** LIFO cleanup sequence with error isolation

**When:** Destroying PTY sessions, context cleanup

**Example:**
```typescript
class PtyCleanupStack {
  private cleanups: Array<() => void> = []

  defer(cleanup: () => void): void {
    this.cleanups.push(cleanup)
  }

  execute(): void {
    // Execute in reverse order (LIFO)
    for (let i = this.cleanups.length - 1; i >= 0; i--) {
      try {
        this.cleanups[i]()
      } catch (error) {
        console.warn('Cleanup failed:', error)
        // Continue with other cleanups
      }
    }
    this.cleanups = []
  }
}

function cleanupPty(ptyId: string) {
  const stack = new PtyCleanupStack()

  // Resource cleanup in reverse order of creation
  stack.defer(() => ptyToSessionMap.delete(ptyId))
  stack.defer(() => ptyToPaneMap.delete(ptyId))
  const unsub = unsubscribeFns.get(ptyId)
  if (unsub) stack.defer(() => unsub())
  stack.defer(() => clearPtyCaches(ptyId, ptyCaches))
  stack.defer(() => destroyPty(ptyId))

  stack.execute()  // Guaranteed execution, error-isolated
}
```

**Why:** Ensures all resources freed even if one cleanup fails, matches creation order

---

## Anti-Patterns to Avoid

### Anti-Pattern 1: Direct PTY Access from Components

**What:** Components directly calling `pty.write()` or `pty.resize()`

**Why bad:** Bypasses service layer, breaks abstraction, no error handling, no lifecycle tracking

**Instead:**
```typescript
// BAD
const pty = getPtyHandle(ptyId)
pty.write('npm test\n')

// GOOD
const terminal = useTerminal()
terminal.writeToPTY(ptyId, 'npm test\n')
```

---

### Anti-Pattern 2: Synchronous PTY Creation

**What:** Blocking render until PTY spawn completes

**Why bad:** Causes UI stutter (PTY spawn is ~50-100ms), blocks event loop

**Instead:**
```typescript
// BAD
function addAgent() {
  const ptyId = createPTYSync(paneId, cols, rows)  // Blocks!
  setPanePty(paneId, ptyId)
}

// GOOD
async function addAgent() {
  const { paneId, ptyId } = await createPaneWithPTY(cwd)  // Async
  // Pane created with PTY attached, single render
}
```

---

### Anti-Pattern 3: Missing Subscription Cleanup

**What:** Subscribing to PTY updates without storing unsubscribe function

**Why bad:** Memory leaks, ghost subscriptions fire after pane closed, stale state updates

**Instead:**
```typescript
// BAD
subscribeToPty(ptyId, handleUpdate)
// Lost reference to unsubscribe function!

// GOOD
const unsub = await subscribeToPty(ptyId, handleUpdate)
unsubscribeFns.set(ptyId, unsub)
// Later: unsub() called during cleanup
```

---

### Anti-Pattern 4: Full Terminal State on Every Update

**What:** Sending entire terminal grid on every update

**Why bad:** Wastes memory (24KB+ per update), triggers full re-renders, kills performance

**Instead:**
```typescript
// BAD
emulator.onUpdate(() => {
  const fullState = emulator.getTerminalState()  // All rows!
  notifySubscribers(fullState)
})

// GOOD
emulator.onUpdate(() => {
  const dirtyUpdate = emulator.getDirtyUpdate(scrollState)  // Only changed rows
  notifySubscribers(dirtyUpdate)
})
```

---

### Anti-Pattern 5: Throwing Errors in Service Layer

**What:** Using `throw` for expected failures (PTY not found, spawn failed)

**Why bad:** Hidden control flow, no type safety, crashes if not caught

**Instead:**
```typescript
// BAD
async function getCwd(ptyId: string): Promise<string> {
  const session = sessions.get(ptyId)
  if (!session) throw new Error('PTY not found')  // Hidden throw!
  return session.cwd
}

// GOOD
async function getCwd(ptyId: string): Promise<string | PtyNotFoundError> {
  const session = sessions.get(ptyId)
  if (!session) return new PtyNotFoundError({ ptyId })  // Explicit return
  return session.cwd
}
```

---

## Integration with Solid.js Reactive Architecture

### Challenge: Bridging Async PTY Events with Sync Reactivity

**Problem:** PTY updates are async I/O events, Solid.js signals are synchronous

**Solution: Signal-driven version counters**
```typescript
function TerminalView({ ptyId }) {
  const [version, setVersion] = createSignal(0)

  // Subscribe to PTY updates
  createEffect(() => {
    const currentPtyId = ptyId
    subscribeToPty(currentPtyId, () => {
      // Async event from PTY
      setVersion(v => v + 1)  // Update signal (sync)
    }).then(unsub => {
      onCleanup(unsub)  // Solid.js cleanup
    })
  })

  // Reactive render when version changes
  createEffect(() => {
    const v = version()  // Track signal
    const emulator = getEmulator(ptyId)
    const update = emulator.getDirtyUpdate(scrollState)
    renderToBuffer(update)
  })
}
```

**Why it works:**
- Async PTY event → synchronous signal update → reactive re-render
- Solid.js detects signal change, batches updates
- No manual render scheduling needed

---

### Pattern: Cache Maps for Sync Access

**Problem:** `getEmulator()` is async in service layer, but components need sync access for rendering

**Solution: Maintain cache in TerminalContext**
```typescript
// In TerminalContext
const ptyCaches = {
  emulators: new Map<string, ITerminalEmulator>(),
  scrollStates: new Map<string, TerminalScrollState>(),
}

// Cache during subscription setup
await subscribeToPty(ptyId, (update) => {
  // Update cache (sync)
  ptyCaches.scrollStates.set(ptyId, update.scrollState)

  // Notify UI
  notifySubscribers(update)
})

// Sync access in components
function TerminalView({ ptyId }) {
  const terminal = useTerminal()

  // No await needed!
  const emulator = terminal.getEmulatorSync(ptyId)
  const scrollState = terminal.getScrollState(ptyId)
}
```

---

### Pattern: Decouple Title Updates from Layout State

**Problem:** Title changes are frequent, updating layout store causes full re-renders

**Solution: Separate TitleContext**
```typescript
// Separate context for title state
const TitleContext = createContext<{
  titles: Map<string, string>
  setTitle: (paneId, title) => void
}>()

// In TerminalContext
emulator.onTitleChange((title) => {
  const paneId = ptyToPaneMap.get(ptyId)
  if (paneId) {
    titleContext.setTitle(paneId, title)  // Doesn't trigger layout update
  }
})

// In TabBar component
const titleContext = useTitle()
const title = () => titleContext.titles.get(props.paneId) ?? 'Shell'
```

**Why:** Avoids Solid.js reactivity cascades, prevents screen flash

---

## Build Order Implications

### Phase 1: PTY Service Layer (No UI)

**Goal:** Spawn PTYs, wire I/O, basic lifecycle

**Components:**
1. `PtyService` interface definition
2. `createPtyService()` factory
3. `createSession()` - PTY spawn + emulator creation
4. `ITerminalEmulator` interface
5. Native bindings adapter (zig-pty wrapper)
6. Basic operations: create, write, destroy

**Validation:**
- Can spawn shell in PTY
- Can write input, read output
- Exit handler fires on shell exit
- No memory leaks (cleanup verified)

**Dependencies:**
- zig-pty (or node-pty fallback)
- Terminal emulator (libghostty-vt or xterm.js headless)

---

### Phase 2: Terminal Emulation Integration

**Goal:** Parse VT sequences, maintain terminal state

**Components:**
1. `GhosttyVTEmulator` implementation
2. VT parser bindings (FFI to libghostty-vt)
3. `getDirtyUpdate()` optimization
4. Scrollback buffer management
5. Mode tracking (cursor key mode, mouse, alt screen)

**Validation:**
- Can render `ls --color` output correctly
- Cursor positioning works (vim navigation)
- Alternate screen switches (vim enter/exit)
- Scrollback accessible (scroll up in shell)

**Dependencies:**
- libghostty-vt (or alternative VT parser)
- Phase 1 complete

---

### Phase 3: Context Layer (Solid.js Integration)

**Goal:** Bridge service layer with reactive UI

**Components:**
1. `TerminalContext` with provider
2. PTY-to-pane mapping logic
3. Session-level PTY tracking
4. Subscription management with cleanup
5. Cache accessors for sync operations

**Validation:**
- Can create PTY from UI action
- Mappings update correctly
- Cleanup verified (no ghost subscriptions)
- Session switch preserves PTY references

**Dependencies:**
- Phase 1, 2 complete
- SessionContext exists

---

### Phase 4: Terminal View Component

**Goal:** Render terminal to TUI

**Components:**
1. `TerminalView` component
2. `setupUnifiedSubscription()` hook
3. Dirty update rendering logic
4. Cursor rendering
5. Scrollback viewport

**Validation:**
- Terminal output renders correctly
- Updates are smooth (no flicker)
- Scrolling works (mouse wheel, keyboard)
- Multiple panes render independently

**Dependencies:**
- Phase 1, 2, 3 complete
- OpenTUI rendering primitives

---

### Phase 5: Input Forwarding

**Goal:** Send keyboard input to PTY

**Components:**
1. Input handler in KeyboardContext
2. Mode-aware encoding (arrow keys, Kitty protocol)
3. Paste bracketing
4. Mouse event forwarding (if enabled)

**Validation:**
- Typing works in shell
- Arrow keys work in vim (application mode)
- Paste works (bracketed paste)
- Ctrl+C/D work correctly

**Dependencies:**
- Phase 4 complete
- KeyboardContext exists

---

### Phase 6: Lifecycle Management

**Goal:** Handle PTY exit, cleanup, multi-agent concurrency

**Components:**
1. Exit handler registration
2. Cleanup stack implementation
3. Agent status tracking (running/stopped/error)
4. Mark-stopped-on-exit (keep in list)
5. Concurrent agent support (no conflicts)

**Validation:**
- PTY exit cleans up resources
- Pane closes on exit
- Status indicators update
- Multiple agents run without interference

**Dependencies:**
- All previous phases complete

---

### Phase 7: Terminal Resize

**Goal:** Handle host terminal dimension changes

**Components:**
1. Terminal dimension detection
2. Resize propagation pipeline
3. PTY resize (`pty.resize()` calls)
4. Emulator resize
5. Layout recalculation

**Validation:**
- Resizing terminal updates all panes
- No broken rendering after resize
- PTYs receive correct SIGWINCH

**Dependencies:**
- Phase 4 complete (rendering)

---

## Technology-Specific Notes

### Bun Runtime

**Consideration:** Native modules must use Bun FFI (not Node-API)

**Implications:**
- **zig-pty** uses Bun FFI (compatible)
- **libghostty-vt** uses Bun FFI (compatible)
- **node-pty** (if used) requires Bun's Node.js compatibility layer

**Recommendation:** Use zig-pty + libghostty-vt (native Bun support from openmux)

---

### Solid.js Reactivity

**Key differences from React:**
- **No virtual DOM:** Direct DOM/buffer updates
- **Fine-grained reactivity:** Signals track at property level
- **No re-render overhead:** Only changed signals trigger updates

**Implications for PTY integration:**
- **Version signals preferred** over full state in context
- **Cache maps safe** (no React memo/useMemo needed)
- **Computed accessors** (getters) must be called at access time, not destructured

---

### OpenTUI Rendering

**Pattern: Direct buffer rendering**
```typescript
<box renderAfter={(buffer, props) => {
  // Direct write to terminal buffer
  for (const [y, cells] of dirtyRows) {
    buffer.writeAt(props.x, props.y + y, renderCells(cells))
  }
}} />
```

**Implication:** Can skip React-style reconciliation, write directly to output

---

## Deployment Considerations

### Resource Limits

**PTYs are expensive:**
- Each PTY = forked process (shell + descendants)
- Memory: ~5-10MB per PTY baseline
- File descriptors: 3 per PTY minimum (stdin/stdout/stderr)

**Scaling implications:**
- 10 agents = 10 PTYs = ~50-100MB memory
- 100 agents = system resource exhaustion
- **Recommendation:** Limit concurrent agents to ~20-30 per app instance

---

### Cleanup on Exit

**Critical: Kill PTYs on app exit (v1 scope)**
- Register `process.on('exit')` handler
- Call `destroyAll()` synchronously
- **Do not** leave orphan shells running

```typescript
process.on('exit', () => {
  ptyService.destroyAll()  // Synchronous cleanup
})

process.on('SIGINT', () => {
  ptyService.destroyAll()
  process.exit(0)
})
```

---

## Open Questions for Implementation

1. **Terminal emulator choice:**
   - Use libghostty-vt (native, fast, complex FFI)?
   - Use xterm.js headless (JS, slower, simpler integration)?
   - Hybrid approach (native for active panes, JS for background)?

2. **Scrollback persistence:**
   - In-memory only (simple, lost on exit)?
   - Disk archive (complex, survives restarts)?
   - Hybrid (recent in-memory, archive overflow)?

3. **Multi-agent concurrency model:**
   - All agents in same session worktree (simple, possible conflicts)?
   - Each agent gets own session worktree (safe, more disk space)?

4. **Agent auto-spawn timing:**
   - On creation (immediate, might stutter)?
   - Deferred to next frame (smooth, slight delay)?
   - Lazy on focus (saves resources, confusing UX)?

5. **Terminal resize strategy:**
   - Fixed dimensions (simple, suboptimal)?
   - Dynamic per pane (complex, best UX)?
   - Global resize (simple, all panes same size)?

---

## Sources

**HIGH confidence (reference implementation):**
- openmux source code analysis (`references/openmux/`)
  - `src/terminal/emulator-interface.ts` - ITerminalEmulator abstraction
  - `src/contexts/TerminalContext.tsx` - Context layer patterns
  - `src/contexts/terminal/pty-lifecycle.ts` - Lifecycle management
  - `src/effect/services/pty/interface.ts` - Service layer API
  - `src/effect/services/pty/prod.ts` - PTY service implementation
  - `src/effect/services/pty/session-factory.ts` - Session creation flow
  - `src/components/TerminalView.tsx` - Rendering integration
  - `CLAUDE.md` - Architecture documentation

**MEDIUM confidence (openmux documentation):**
- openmux README.md - High-level architecture diagram
- openmux detach/attach patterns

**Context applied:**
- Chofer project context (`.planning/PROJECT.md`)
- Current architecture (`.planning/codebase/ARCHITECTURE.md`)
- Directory structure (`.planning/codebase/STRUCTURE.md`)

---

## Confidence Assessment

| Area | Confidence | Rationale |
|------|------------|-----------|
| Component boundaries | HIGH | Extracted from working openmux codebase |
| Data flow patterns | HIGH | Traced through openmux source code |
| Solid.js integration | HIGH | Direct analysis of openmux contexts |
| Build order dependencies | MEDIUM | Inferred from component relationships |
| Resource cleanup patterns | HIGH | Verified in pty-lifecycle.ts |
| Performance optimizations | HIGH | Dirty update pattern documented and implemented |
| Technology compatibility | HIGH | Bun + Solid.js + zig-pty verified in openmux |
| Scalability limits | MEDIUM | Based on PTY resource characteristics |
