/**
 * Git context service -- provides branch, status, and diff stats for a working directory.
 *
 * Exports pure parsing functions (tested) and an async getGitContext that runs git commands.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface GitFileStatus {
  path: string;
  status: "M" | "A" | "D" | "R" | "??" | string;
  additions: number;
  deletions: number;
}

export interface GitContext {
  branch: string;
  files: GitFileStatus[];
  totalAdditions: number;
  totalDeletions: number;
}

// ---------------------------------------------------------------------------
// Pure parsing functions (exported for testing)
// ---------------------------------------------------------------------------

/**
 * Parse `git status --porcelain` output.
 *
 * Each line format: `XY path` or `XY old -> new` for renames.
 * The first 2 characters are the status code; the rest (after a space) is the path.
 */
export function parseGitStatus(
  output: string,
): Array<{ path: string; status: string }> {
  const lines = output.split("\n").filter((l) => l.trim().length > 0);
  const result: Array<{ path: string; status: string }> = [];

  for (const line of lines) {
    // Status is the first 2 characters (XY); path starts at index 3
    const xy = line.slice(0, 2);
    const rest = line.slice(3);

    // Determine the effective status code
    // For renames (R), the format is "old -> new"
    // For untracked (??), keep as-is
    // For others, pick the non-space character from XY
    let status: string;
    if (xy === "??") {
      status = "??";
    } else {
      // Pick the meaningful status: index (X) if not space, else worktree (Y)
      const x = xy[0]!;
      const y = xy[1]!;
      status = x !== " " ? x : y;
    }

    // Handle renames: extract destination path after " -> "
    let filePath: string;
    const arrowIdx = rest.indexOf(" -> ");
    if (arrowIdx !== -1 && status === "R") {
      filePath = rest.slice(arrowIdx + 4);
    } else {
      filePath = rest;
    }

    result.push({ path: filePath, status });
  }

  return result;
}

/**
 * Parse `git diff --numstat` output.
 *
 * Each line: `additions\tdeletions\tpath`
 * Binary files show: `-\t-\tpath` -- set both to 0.
 */
export function parseDiffNumstat(
  output: string,
): Array<{ path: string; additions: number; deletions: number }> {
  const lines = output.split("\n").filter((l) => l.trim().length > 0);
  const result: Array<{ path: string; additions: number; deletions: number }> =
    [];

  for (const line of lines) {
    const parts = line.split("\t");
    if (parts.length < 3) continue;

    const addStr = parts[0]!;
    const delStr = parts[1]!;
    const filePath = parts.slice(2).join("\t"); // path may contain tabs (unlikely but safe)

    const additions = addStr === "-" ? 0 : parseInt(addStr, 10);
    const deletions = delStr === "-" ? 0 : parseInt(delStr, 10);

    result.push({
      path: filePath,
      additions: isNaN(additions) ? 0 : additions,
      deletions: isNaN(deletions) ? 0 : deletions,
    });
  }

  return result;
}

/**
 * Merge git status entries with numstat diff data by path.
 * Status entries without numstat data get additions=0, deletions=0.
 */
export function mergeGitData(
  statusEntries: Array<{ path: string; status: string }>,
  numstatEntries: Array<{
    path: string;
    additions: number;
    deletions: number;
  }>,
): GitFileStatus[] {
  const numstatMap = new Map<
    string,
    { additions: number; deletions: number }
  >();
  for (const entry of numstatEntries) {
    numstatMap.set(entry.path, {
      additions: entry.additions,
      deletions: entry.deletions,
    });
  }

  return statusEntries.map((s) => {
    const diff = numstatMap.get(s.path);
    return {
      path: s.path,
      status: s.status,
      additions: diff?.additions ?? 0,
      deletions: diff?.deletions ?? 0,
    };
  });
}

// ---------------------------------------------------------------------------
// Async git context fetcher
// ---------------------------------------------------------------------------

async function runGitCommand(
  args: string[],
  cwd: string,
): Promise<{ ok: boolean; output: string }> {
  try {
    const proc = Bun.spawn(["git", ...args], {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
    });
    const exitCode = await proc.exited;
    if (exitCode !== 0) {
      return { ok: false, output: "" };
    }
    const output = await new Response(proc.stdout).text();
    return { ok: true, output: output.trim() };
  } catch {
    return { ok: false, output: "" };
  }
}

/**
 * Get git context for a working directory.
 * Runs three git commands in parallel: branch, status, diff numstat.
 * Returns sensible defaults if any command fails.
 */
export async function getGitContext(cwd: string): Promise<GitContext> {
  const [branchResult, statusResult, numstatResult] = await Promise.all([
    runGitCommand(["rev-parse", "--abbrev-ref", "HEAD"], cwd),
    runGitCommand(["status", "--porcelain", "-uall"], cwd),
    runGitCommand(["diff", "--numstat"], cwd),
  ]);

  const branch = branchResult.ok ? branchResult.output : "unknown";
  const statusEntries = statusResult.ok
    ? parseGitStatus(statusResult.output)
    : [];
  const numstatEntries = numstatResult.ok
    ? parseDiffNumstat(numstatResult.output)
    : [];

  const files = mergeGitData(statusEntries, numstatEntries);
  const totalAdditions = files.reduce((sum, f) => sum + f.additions, 0);
  const totalDeletions = files.reduce((sum, f) => sum + f.deletions, 0);

  return { branch, files, totalAdditions, totalDeletions };
}
