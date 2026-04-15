# Codebase Structure

**Analysis Date:** 2026-04-15

## Directory Layout

```
chofer/
├── src/
│   ├── index.tsx              # Entry point: render App to terminal
│   ├── App.tsx                # Root component: SessionProvider → CommandProvider → AppLayout
│   ├── commands/              # Command registry and execution system
│   │   ├── index.ts           # Exports (public API)
│   │   ├── types.ts           # CommandId union, CommandDefinition, CommandEffect types
│   │   ├── registry.ts        # Map-based registry, getCommand, getAvailableCommands
│   │   ├── CommandContext.tsx # Command state, effect routing, keyboard shortcuts
│   │   ├── definitions.ts     # registerAllCommands() - defines 30+ commands
│   │   └── shortcut.ts        # parseShortcut, matchesShortcut utilities
│   ├── contexts/              # Global state providers
│   │   └── SessionContext.tsx # SessionProvider + useSession hook
│   ├── components/            # Solid.js TUI components
│   │   ├── Home.tsx           # Landing screen when no session active
│   │   ├── Sidebar.tsx        # Repository/session tree navigation
│   │   ├── ContentArea.tsx    # Main content area with TabBar
│   │   ├── TabBar.tsx         # Agent tabs
│   │   ├── StatusBar.tsx      # Bottom status bar
│   │   ├── CommandPalette.tsx # Command search/execute dialog
│   │   └── ConfirmDialog.tsx  # Yes/no confirmation dialog
│   └── services/              # Business logic + persistence
│       ├── index.ts           # Exports all services
│       ├── types.ts           # Repository, Session, Agent types
│       ├── db.ts              # SQLite database (schema, queries, choferDb API)
│       ├── logger.ts          # Pino logger instance
│       ├── git.ts             # Git operations (clone, workcopy)
│       ├── repository.ts      # Repository add/remove operations
│       ├── session.ts         # Session add/remove, active session tracking
│       └── agent.ts           # Agent add/remove, status tracking
├── package.json               # Bun project (Solid.js, @opentui/solid, pino)
├── tsconfig.json              # TypeScript strict mode with verbatimModuleSyntax
└── bun.lockb                  # Bun lockfile (binary format)
```

## Directory Purposes

**`src/`:**
- Purpose: All TypeScript/TSX source code
- Contains: Components, contexts, services, commands
- Key files: `index.tsx`, `App.tsx`

**`src/commands/`:**
- Purpose: Command registry, definitions, and execution routing
- Contains: Command types, registry map, effect router, keyboard shortcut handler
- Key files: `registry.ts`, `CommandContext.tsx`, `definitions.ts`

**`src/contexts/`:**
- Purpose: Global state using Solid.js stores
- Contains: SessionContext (data state), CommandContext (interaction state)
- Key files: `SessionContext.tsx`

**`src/components/`:**
- Purpose: Solid.js TUI components using @opentui/solid primitives
- Contains: Layout components (Sidebar, ContentArea, StatusBar), dialogs, overlays
- Key files: `App.tsx` (layout), `CommandPalette.tsx`, `ConfirmDialog.tsx`

**`src/services/`:**
- Purpose: Business logic, database access, file operations
- Contains: Database schema and queries, git operations, entity lifecycle
- Key files: `db.ts` (persistence layer), `repository.ts`, `session.ts`, `agent.ts`

## Key File Locations

**Entry Points:**
- `src/index.tsx`: Bun entry point - imports App, calls render()
- `src/App.tsx`: Root component - SessionProvider → CommandProvider → AppLayout

**Configuration:**
- `package.json`: Bun manifest, dependencies (Solid.js, @opentui/solid, pino)
- `tsconfig.json`: Strict TypeScript with `verbatimModuleSyntax: true`, `noUncheckedIndexedAccess: true`
- `.env` files: Not in repo - environment configuration stored at runtime

**Core Logic:**
- `src/contexts/SessionContext.tsx`: Central state store (repositories, sessions, agents, mutations)
- `src/commands/CommandContext.tsx`: Command execution, palette state, keyboard handler
- `src/commands/definitions.ts`: 30+ command definitions using session context
- `src/services/db.ts`: SQLite schema, query preparation, data loading

**Testing:**
- No test files in current codebase (focus on TUI development)

## Naming Conventions

**Files:**
- Components: PascalCase (e.g., `Sidebar.tsx`, `CommandPalette.tsx`)
- Services: camelCase (e.g., `repository.ts`, `session.ts`)
- Contexts: PascalCase with `Context` suffix (e.g., `SessionContext.tsx`)

**Functions:**
- Component functions: PascalCase
- Service functions: camelCase (e.g., `addRepository()`, `setActiveSession()`)
- Command handlers: use session context methods directly

**Variables:**
- React/Solid hooks: `const [value, setValue]` or signal-based `const [signal, setSignal]`
- Context values: camelCase (e.g., `paletteOpen`, `activeSessionId`)
- Types: PascalCase (e.g., `CommandDefinition`, `Session`)

**Types:**
- Component types: Named suffixed with Props (handled via JSX in Solid.js)
- Service types: Entity names (Repository, Session, Agent)
- Command types: CommandId (union), CommandDefinition, CommandEffect

## Where to Add New Code

**New Feature (e.g., "close all sessions"):**
- Command definition: Add to `src/commands/definitions.ts` (defineCommand call)
- Implementation: Call session context method (session.removeSession)
- Effect: Input, confirm, or submenu (depends on UX)
- Files touched: `src/commands/definitions.ts`, possibly `src/contexts/SessionContext.tsx` if new mutation needed

**New Component/Module:**
- UI component: `src/components/{Name}.tsx` - import from contexts, follow Solid.js patterns
- Service layer: `src/services/{name}.ts` - export functions, import `choferDb` and other services
- Context extension: Add computed accessors or mutations to `SessionContext.tsx`

**Utilities:**
- Shared helpers: `src/services/` (for business logic), `src/commands/` (for command utilities)
- Current pattern: Small focused modules, no separate utils/ directory

**New Database Entity (e.g., "Task"):**
1. Define schema in `src/services/db.ts` (CREATE TABLE)
2. Add type to `src/services/types.ts`
3. Add prepared statements in db.ts stmts object
4. Export API from db.ts (e.g., insertTask, deleteTask)
5. Create `src/services/task.ts` with lifecycle functions
6. Add to SessionContext if needed (e.g., tasks: Task[])
7. Register commands in `src/commands/definitions.ts`

## Special Directories

**`~/.chofer/` (Home directory):**
- Purpose: Runtime data storage (database, repos, sessions)
- Generated: Yes (created at runtime if missing)
- Committed: No (local only)
- Subdirectories:
  - `data.db`: SQLite database (repos, sessions, agents, app state)
  - `repositories/`: Cloned git repositories
  - `sessions/`: Session workcopy files (tied to specific session)

**`references/`:**
- Purpose: External reference implementations (openmux terminal multiplexer)
- Generated: No
- Committed: Yes (git submodule or full tree)
- Not used in main app - informational only

**`node_modules/`:**
- Purpose: Bun/npm dependencies
- Generated: Yes (via bun install)
- Committed: No (bun.lockb provides reproducibility)

## Imports and Path Aliases

**Current style:**
- No path aliases in tsconfig.json (uses relative imports)
- Relative imports: `import { useSession } from "../contexts/SessionContext"`
- Package imports: `import { createSignal } from "solid-js"`

**Future consideration:**
- Could add `@/*` alias: `"paths": { "@/*": ["./src/*"] }`
- Would simplify deep nesting, e.g., `import { useSession } from "@/contexts/SessionContext"`

## Build and Runtime

**Build:** No explicit build step - Bun runs TypeScript directly

**Entry command:** `bun run --watch src/index.tsx` (dev mode with reload)

**Database initialization:** Automatic in `src/services/db.ts` (schema created on first run)

**Data flow startup:**
1. App renders, SessionProvider mounts
2. choferDb.loadAll() loads repositories, sessions, agents from database
3. SessionContext initialized with persisted state
4. Components render based on loaded state
5. CommandProvider mounts, registerAllCommands() registers all 30+ commands
6. Keyboard listener attached, palette ready for input

