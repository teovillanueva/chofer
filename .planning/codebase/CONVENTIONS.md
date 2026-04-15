# Coding Conventions

**Analysis Date:** 2026-04-15

## Naming Patterns

**Files:**
- Services: PascalCase with descriptive name (`src/services/db.ts`, `src/services/git.ts`, `src/services/logger.ts`)
- Components: PascalCase matching export name (`src/components/CommandPalette.tsx`, `src/components/Sidebar.tsx`)
- Contexts: PascalCase with Context suffix (`src/contexts/SessionContext.tsx`)
- Utilities: camelCase with descriptive name (`src/commands/shortcut.ts`)
- Type definition files: lowercase with type-specific name (`src/commands/types.ts`, `src/services/types.ts`)

**Functions:**
- camelCase for all functions, both exported and internal
- Descriptive verb-noun pattern: `addRepository()`, `removeSession()`, `filterCommands()`, `parseShortcut()`
- Custom hooks follow `use*` prefix: `useSession()`, `useCommands()`, `useKeyboard()`, `useTerminalDimensions()`
- Private helper functions: camelCase without export keyword

**Variables:**
- camelCase for all variables and constants
- Module-level constants: camelCase (`const SIDEBAR_WIDTH = 28`, `const DATA_DIR = path.join(...)`)
- Signal/reactive values: camelCase (`const [paletteOpen, setPaletteOpen] = createSignal(false)`)
- State objects: camelCase with descriptive name (`const state`, `const session`, `const repo`)

**Types:**
- Interface names: PascalCase with descriptive name (`CommandDefinition`, `PaletteCommand`, `SessionState`)
- Type aliases: PascalCase (`CommandId`, `CommandEffect`, `AgentStatus`, `AgentCommand`)
- Generic type parameters: Single uppercase letters when generic (e.g., `<T>`) or descriptive PascalCase
- Union types use `|` with clear alternatives: `"idle" | "running" | "stopped" | "error"`

## Code Style

**Formatting:**
- No explicit linter/formatter configured in package.json
- Use ESNext target throughout (tsconfig: `"target": "ESNext"`)
- Import statements organized with type imports first using `import type` syntax (required by `verbatimModuleSyntax: true`)
- Two-space indentation (observed in all files)
- Single quotes for strings (consistent across codebase)
- Trailing commas in multi-line structures

**Linting:**
- Not explicitly configured; pre-existing TypeScript errors noted in memory (e.g., `"round"` vs `"rounded"` borderStyle)
- Strict TypeScript enabled: `"strict": true`
- `noUncheckedIndexedAccess: true` requires guard checks on array access: `array[idx]` must be checked for undefined
- `noImplicitOverride: true` requires explicit `override` keyword in subclass methods
- `noFallthroughCasesInSwitch: true` enforces switch case handling

## Import Organization

**Order:**
1. External/framework imports (`solid-js`, `@opentui/*`, `pino`, `bun:*`)
2. Type imports (`import type { ... }`)
3. Relative imports from services, contexts, components
4. Local types and utilities

**Example from `App.tsx`:**
```typescript
import { Show } from "solid-js";
import { SessionProvider, useSession } from "./contexts/SessionContext";
import { CommandProvider, useCommands } from "./commands";
import { Home } from "./components/Home";
import { Sidebar } from "./components/Sidebar";
import { ContentArea } from "./components/ContentArea";
import { StatusBar } from "./components/StatusBar";
import { CommandPalette } from "./components/CommandPalette";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { useTerminalDimensions } from "@opentui/solid";
```

**Path Aliases:**
- Not used; all imports use relative paths (`./`, `../`)

## Error Handling

**Patterns:**
- Throw descriptive `Error` instances with message context: `throw new Error(\`git clone failed: ${stderr.trim()}\`)`
- Command effects use confirm dialog for destructive operations before execution
- Input validation in command handlers with error messages shown as toast notifications
- Promise-based errors caught in `CommandContext.wrapInputSubmit()` with `try/catch`
- Service functions throw errors which bubble up and are caught at UI layer
- No try/catch in components; rely on service-layer error handling

**Example from `git.ts`:**
```typescript
const exitCode = await proc.exited;
if (exitCode !== 0) {
  const stderr = await new Response(proc.stderr).text();
  throw new Error(`git clone failed: ${stderr.trim()}`);
}
```

**Example from `CommandContext.tsx` error wrapping:**
```typescript
const wrapInputSubmit = (onSubmit: (value: string) => void) => {
  return (value: string) => {
    closePalette();
    try {
      const result: unknown = onSubmit(value);
      if (result && typeof (result as any).catch === "function") {
        (result as any).catch((err: Error) => showToast(err.message));
      }
    } catch (err: any) {
      showToast(err.message ?? String(err));
    }
  };
};
```

## Logging

**Framework:** `pino` (`src/services/logger.ts`)

**Patterns:**
- Centralized logger export: `export const logger = pino(...)`
- Logs written to file at `~/.chofer/chofer.log`
- Debug level logging: `{ level: "debug" }`
- Not currently used in component/command code (focus on error handling via UI feedback)

## Comments

**When to Comment:**
- Comments used for section separation in larger functions (e.g., `// ── Palette state ────────────────────`)
- Comments clarify intent for non-obvious logic
- JSDoc-style comments for public interfaces and effects
- Inline comments for keyboard shortcuts and effect routing logic

**JSDoc/TSDoc:**
- Minimal JSDoc usage; interfaces and types are self-documenting
- JSDoc present on interface properties when clarification needed: `/** Reactive accessor - when false, command is hidden from palette */`
- Command definitions documented via title, keywords, and description fields rather than code comments

**Example from `types.ts`:**
```typescript
export interface CommandDefinition {
  id: CommandId;
  title: string;
  keywords?: string[];
  shortcut?: Shortcut;
  /** Single-key shortcut shown in submenu palette */
  paletteKey?: string;
  /** Reactive accessor - when false, command is hidden from palette */
  enabled?: Accessor<boolean>;
  /** Static child command IDs for submenus */
  children?: CommandId[];
  /** What happens when the command is executed */
  execute?: () => CommandEffect;
}
```

## Function Design

**Size:** Functions are concise; complex logic broken into helper functions
  - Short helpers: 5-20 lines (e.g., `filterCommands()`, `parseShortcut()`, `matchesShortcut()`)
  - Medium handlers: 20-50 lines (e.g., `executeCommand()`, `routeEffect()`)
  - Larger functions accept context via closure rather than parameters

**Parameters:**
- Minimal parameter lists; prefer closures over parameter passing
- Service functions accept domain objects directly: `addSession(repo, name?)`, `removeRepository(repo)`
- Component props use interface types: `CommandPaletteProps`, extending `ParentProps` where needed
- Optional parameters use `?` suffix and default values in function body

**Return Values:**
- Explicit return types on all function signatures
- Service functions return domain objects or void: `Promise<Repository>`, `void`
- Command execution returns `CommandEffect | void`
- Reactive signals accessed via function calls: `session.state.activeSessionId`, `commands.paletteOpen()`

## Module Design

**Exports:**
- Barrel files aggregate public API: `src/commands/index.ts`, `src/services/index.ts`
- Mix of type and value exports in barrel files
- Services exported as singleton objects: `export const choferDb = { ... }`, `export const logger = pino(...)`
- Context providers export both Provider component and hook: `export function CommandProvider` and `export function useCommands()`

**Barrel Files:**
- `src/commands/index.ts` re-exports types, functions, and components from commands module
- `src/services/index.ts` re-exports all service objects and types
- Used for clean consumer imports: `import { useSession } from "./contexts/SessionContext"` or `import { choferDb, logger } from "../services"`

## Component Patterns

**Solid.js Pattern:**
- Components are functions returning JSX
- No lifecycle hooks beyond `createEffect`, `onCleanup`, `onMount`
- Reactive values via `createSignal`, `createMemo`, `createStore`
- Conditional rendering with `<Show>` and loops with `<For>`
- Event handlers use arrow functions with proper type annotations: `(e: KeyEvent) => void`

**Context Usage:**
- `CommandProvider` must wrap inside `SessionProvider` (commands use `useSession()`)
- Hooks throw if context missing: `if (!ctx) throw new Error("useCommands must be used within CommandProvider")`

---

*Convention analysis: 2026-04-15*
