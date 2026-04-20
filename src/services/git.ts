import path from "path";
import fs from "fs";

const DATA_DIR = path.join(process.env.HOME ?? "~", ".chofer");
const REPOS_DIR = path.join(DATA_DIR, "repositories");
const SESSIONS_DIR = path.join(DATA_DIR, "sessions");

fs.mkdirSync(REPOS_DIR, { recursive: true });
fs.mkdirSync(SESSIONS_DIR, { recursive: true });

export { REPOS_DIR, SESSIONS_DIR };

/** Extract repo name from a git URL */
export function repoNameFromUrl(url: string): string {
  // Handle URLs like:
  // https://github.com/user/repo.git
  // git@github.com:user/repo.git
  // /local/path/to/repo
  const base = url.split("/").pop() ?? url;
  return base.replace(/\.git$/, "");
}

/** Clone a remote repo to ~/.chofer/repositories/<name> */
export async function cloneRepository(url: string): Promise<{ name: string; path: string }> {
  const name = repoNameFromUrl(url);
  const dest = path.join(REPOS_DIR, name);

  if (fs.existsSync(dest)) {
    // Already cloned, just fetch
    await fetchRepository(dest);
    return { name, path: dest };
  }

  const proc = Bun.spawn(["git", "clone", url, dest], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const exitCode = await proc.exited;
  if (exitCode !== 0) {
    const stderr = await new Response(proc.stderr).text();
    throw new Error(`git clone failed: ${stderr.trim()}`);
  }

  return { name, path: dest };
}

/** Fetch all remotes in a repository */
export async function fetchRepository(repoPath: string): Promise<void> {
  const proc = Bun.spawn(["git", "fetch", "--all"], {
    cwd: repoPath,
    stdout: "pipe",
    stderr: "pipe",
  });
  const exitCode = await proc.exited;
  if (exitCode !== 0) {
    const stderr = await new Response(proc.stderr).text();
    throw new Error(`git fetch failed: ${stderr.trim()}`);
  }
}

/** Create a session workcopy via git clone --local */
export async function createSessionWorkcopy(
  repoPath: string,
  repoName: string,
  sessionId: string
): Promise<string> {
  const sessionsRepoDir = path.join(SESSIONS_DIR, repoName);
  fs.mkdirSync(sessionsRepoDir, { recursive: true });

  const dest = path.join(sessionsRepoDir, sessionId);

  // Fetch latest before cloning
  await fetchRepository(repoPath);

  const proc = Bun.spawn(["git", "clone", "--local", repoPath, dest], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const exitCode = await proc.exited;
  if (exitCode !== 0) {
    const stderr = await new Response(proc.stderr).text();
    throw new Error(`git clone --local failed: ${stderr.trim()}`);
  }

  // Create a unique branch for this session
  const branchProc = Bun.spawn(["git", "checkout", "-b", `chofer/${sessionId}`], {
    cwd: dest,
    stdout: "pipe",
    stderr: "pipe",
  });
  await branchProc.exited;

  return dest;
}

/** Remove a session workcopy from disk */
export function removeSessionWorkcopy(repoName: string, sessionId: string): void {
  const dest = path.join(SESSIONS_DIR, repoName, sessionId);
  if (fs.existsSync(dest)) {
    fs.rmSync(dest, { recursive: true, force: true });
  }
}

/** Remove a repository and all its sessions from disk */
export function removeRepositoryFromDisk(repoName: string): void {
  const repoDir = path.join(REPOS_DIR, repoName);
  if (fs.existsSync(repoDir)) {
    fs.rmSync(repoDir, { recursive: true, force: true });
  }
  const sessionsDir = path.join(SESSIONS_DIR, repoName);
  if (fs.existsSync(sessionsDir)) {
    fs.rmSync(sessionsDir, { recursive: true, force: true });
  }
}
