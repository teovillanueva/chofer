# Testing Patterns

**Analysis Date:** 2026-04-15

## Test Framework

**Status:** Not configured

- No test framework installed (Jest, Vitest, Bun test not present in package.json)
- No test files exist in `/src` directory
- Package.json contains only `dev` script: `"dev": "bun run --watch src/index.tsx"`
- TypeScript config has `noEmit: true` (no compilation output)
- No typecheck script available; manual checking via `npx tsc --noEmit`

**Recommendation for setup:**
- Bun native test runner is available (no install needed)
- Can use `bun test` for unit tests directly

## Testing Strategy

**Current State:**
- No automated tests implemented
- Manual testing only
- No CI/CD pipeline visible

**Manual Testing Approach:**
The codebase is designed for manual TUI testing with:
- Terminal-based UI rendering via `@opentui/solid`
- Real database interactions with SQLite at `~/.chofer/data.db`
- File system operations (git cloning, repo management)

## Architecture for Testability

**Highly Testable Components:**

1. **Type-driven functions** (`src/commands/shortcut.ts`, `src/commands/registry.ts`)
   - Pure functions with clear inputs/outputs
   - Easy to unit test
   ```typescript
   // src/commands/shortcut.ts - pure utility
   export function parseShortcut(str: string): Shortcut { ... }
   export function matchesShortcut(event: {...}, shortcut: Shortcut): boolean { ... }
   ```

2. **Service layer** (`src/services/*.ts`)
   - Separated from UI
   - Async operations (git, database)
   - Can be tested with fixtures
   ```typescript
   // src/services/repository.ts - clear responsibility
   export function findExistingRepo(url: string): Repository | undefined
   export async function addRepository(url: string): Promise<Repository>
   export function removeRepository(repo: Repository): void
   ```

3. **Type definitions** (`src/services/types.ts`, `src/commands/types.ts`)
   - Self-documenting interfaces
   - Domain model clarity

**Harder to Test:**

1. **Solid.js components** - Require component testing framework
2. **Context providers** - State management tied to Solid.js reactivity
3. **TUI rendering** - Terminal output verification needed
4. **Database layer** - SQLite integration, file system side effects

## Test Patterns (Recommended)

### Pure Function Tests

For utilities like `shortcut.ts`:

```typescript
// Recommended: Bun test format
describe("parseShortcut", () => {
  it("parses Ctrl+S", () => {
    const result = parseShortcut("Ctrl+S");
    expect(result).toEqual({ ctrl: true, key: "s", shift: undefined });
  });

  it("parses Ctrl+Shift+W", () => {
    const result = parseShortcut("Ctrl+Shift+W");
    expect(result).toEqual({ ctrl: true, shift: true, key: "w" });
  });
});

describe("matchesShortcut", () => {
  it("matches exact shortcut", () => {
    const shortcut = { ctrl: true, key: "s" };
    const event = { ctrl: true, shift: false, name: "s" };
    expect(matchesShortcut(event, shortcut)).toBe(true);
  });

  it("does not match different modifier", () => {
    const shortcut = { ctrl: true, key: "s" };
    const event = { ctrl: false, shift: false, name: "s" };
    expect(matchesShortcut(event, shortcut)).toBe(false);
  });
});
```

### Service Tests with Mocking

For services that call external systems:

```typescript
// Mocking pattern for git operations
describe("addRepository", () => {
  beforeEach(() => {
    // Mock Bun.spawn for git operations
    // Mock choferDb operations
  });

  it("throws if repository already exists", async () => {
    // Setup existing repo
    expect(() => addRepository("https://github.com/user/repo")).toThrow(
      /already exists/
    );
  });

  it("calls cloneRepository with URL", async () => {
    // Verify Bun.spawn was called with ["git", "clone", ...]
  });

  it("stores repository in database", async () => {
    // Verify choferDb.insertRepo was called
  });
});
```

### Database Tests

For SQLite operations:

```typescript
describe("choferDb", () => {
  let testDb: Database;

  beforeEach(() => {
    // Create in-memory test database
    testDb = new Database(":memory:");
    // Initialize schema same as db.ts
  });

  afterEach(() => {
    testDb.close();
  });

  it("stores and retrieves repository", () => {
    const repo = { id: "repo-1", name: "test", url: "...", path: "..." };
    choferDb.insertRepo(repo);
    const all = choferDb.loadAll();
    expect(all.repositories).toContainEqual(repo);
  });
});
```

### Command Registry Tests

For command definition and routing:

```typescript
describe("Command Registry", () => {
  beforeEach(() => {
    clearRegistry();
  });

  it("defines and retrieves commands", () => {
    const def = { id: "test-cmd", title: "Test", execute: () => undefined };
    defineCommand(def);
    expect(getCommand("test-cmd")).toEqual(def);
  });

  it("filters commands by enabled state", () => {
    defineCommand({
      id: "enabled-cmd",
      title: "Enabled",
      enabled: () => true,
    });
    defineCommand({
      id: "disabled-cmd",
      title: "Disabled",
      enabled: () => false,
    });

    const available = getAvailableCommands();
    expect(available.map(c => c.id)).toContain("enabled-cmd");
    expect(available.map(c => c.id)).not.toContain("disabled-cmd");
  });
});
```

## Test File Organization

**Recommended structure:**
```
src/
├── services/
│   ├── db.ts
│   ├── db.test.ts          (co-located with source)
│   ├── git.ts
│   ├── git.test.ts
│   └── ...
├── commands/
│   ├── shortcut.ts
│   ├── shortcut.test.ts
│   ├── registry.ts
│   ├── registry.test.ts
│   └── ...
└── __tests__/              (for integration/component tests)
    ├── command-flow.test.ts
    └── session-lifecycle.test.ts
```

**Convention:** `.test.ts` suffix co-located with source files for unit tests

## Mocking Patterns

**Recommended mocks:**

1. **Bun.spawn** - Mock git operations without actually cloning
   ```typescript
   mock.module("bun", () => ({
     spawn: () => ({ exited: 0, stdout: "...", stderr: "" })
   }));
   ```

2. **File system** - Mock fs operations for git, session, and repo operations
   ```typescript
   mock.module("fs", () => ({
     mkdirSync: () => {},
     existsSync: () => true,
     rmSync: () => {},
   }));
   ```

3. **SQLite Database** - Use in-memory database for testing
   ```typescript
   const testDb = new Database(":memory:");
   // Initialize schema, run tests, no disk I/O
   ```

4. **Path operations** - Path module typically doesn't need mocking

**What to mock:**
- External process calls (git, shell commands)
- File system operations (when side effects not needed)
- Date/time for reproducible tests (use `Date.now()` mocks)

**What NOT to mock:**
- Core logic (shortcut parsing, command filtering)
- Database schema initialization (test with real SQLite)
- Type system validation

## Coverage Goals

**No formal coverage requirements implemented**

**Recommended coverage targets:**
- **Critical:** Service functions (git, repository, session management) → 80%+
- **Important:** Command registry and shortcut matching → 75%+
- **Optional:** Component rendering (requires Solid.js testing library)

## Integration Test Example

For full command-flow testing:

```typescript
describe("Command Flow: Add Repository", () => {
  let session: SessionContextValue;
  let commands: CommandContextValue;

  beforeEach(async () => {
    // Setup session context with test database
    // Setup command registry
    // Mock git operations
  });

  it("executes add-repository command and creates repo", async () => {
    const command = getCommand("add-repository");
    const effect = command?.execute?.();

    expect(effect?.type).toBe("input");

    // Simulate user input
    const result = await effect.onSubmit("https://github.com/test/repo");

    // Verify repository was added to session state
    expect(session.state.repositories).toHaveLength(1);
    expect(session.state.repositories[0].name).toBe("repo");
  });

  it("shows error toast when repository already exists", async () => {
    // Add repo once
    await addRepository("https://github.com/test/repo");

    // Try adding same repo
    const command = getCommand("add-repository");
    const effect = command?.execute?.();

    // Toast message should contain "already exists"
    expect(commands.toast()).toMatch(/already exists/);
  });
});
```

## Test Execution

**When testing framework is added:**

```bash
# Run all tests
bun test

# Run specific file
bun test src/commands/shortcut.test.ts

# Watch mode
bun test --watch

# Coverage (if configured)
bun test --coverage
```

---

*Testing analysis: 2026-04-15*
