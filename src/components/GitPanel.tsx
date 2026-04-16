import { createSignal, createEffect, on, onCleanup, For, Show } from "solid-js";
import { getGitContext, type GitContext } from "../services/git-context";

const GIT_POLL_INTERVAL = 5000;

interface GitPanelProps {
  sessionPath: string;
}

/** Map git status codes to colored display characters */
function statusDisplay(status: string): { char: string; color: string } {
  switch (status) {
    case "M":
      return { char: "M", color: "yellow" };
    case "A":
      return { char: "A", color: "green" };
    case "D":
      return { char: "D", color: "red" };
    case "R":
      return { char: "R", color: "blue" };
    case "??":
      return { char: "?", color: "gray" };
    default:
      return { char: status.charAt(0) || "?", color: "gray" };
  }
}

/** Truncate a file path to fit within maxLen characters */
function truncatePath(filePath: string, maxLen: number): string {
  if (filePath.length <= maxLen) return filePath;
  // Show the filename part, or truncate from the left
  const parts = filePath.split("/");
  const filename = parts[parts.length - 1] ?? filePath;
  if (filename.length >= maxLen) return filename.slice(0, maxLen - 1) + "\u2026";
  return "\u2026" + filePath.slice(filePath.length - maxLen + 1);
}

export function GitPanel(props: GitPanelProps) {
  const [context, setContext] = createSignal<GitContext>({
    branch: "...",
    files: [],
    totalAdditions: 0,
    totalDeletions: 0,
  });

  let pollInProgress = false;
  let intervalId: ReturnType<typeof setInterval> | null = null;

  async function poll() {
    if (pollInProgress) return;
    pollInProgress = true;
    try {
      const ctx = await getGitContext(props.sessionPath);
      setContext(ctx);
    } finally {
      pollInProgress = false;
    }
  }

  function startPolling() {
    if (intervalId !== null) clearInterval(intervalId);
    // Immediate poll on mount / path change
    poll();
    intervalId = setInterval(poll, GIT_POLL_INTERVAL);
  }

  // Start polling on mount and restart when sessionPath changes
  createEffect(
    on(
      () => props.sessionPath,
      () => startPolling(),
    ),
  );

  onCleanup(() => {
    if (intervalId !== null) clearInterval(intervalId);
  });

  // Max width for file paths: panel is 28 inner (30 - 2 border), minus status char (2) and diff stats (~8)
  const MAX_PATH_LEN = 16;

  return (
    <box
      width={30}
      flexDirection="column"
      border={true}
      borderColor="gray"
      title=" GIT "
      titleAlignment="left"
    >
      {/* Branch line */}
      <box height={1} paddingLeft={1}>
        <text fg="cyan" bold>
          {`\u2387 ${context().branch}`}
        </text>
      </box>

      {/* File list */}
      <Show
        when={context().files.length > 0}
        fallback={
          <box flexGrow={1} paddingLeft={1}>
            <text fg="gray">{"Clean"}</text>
          </box>
        }
      >
        <box flexDirection="column" flexGrow={1} paddingLeft={1}>
          <For each={context().files}>
            {(file) => {
              const sd = () => statusDisplay(file.status);
              const diffStr = () => {
                if (file.additions === 0 && file.deletions === 0) return "";
                return ` +${file.additions}-${file.deletions}`;
              };
              return (
                <box height={1} flexDirection="row">
                  <text fg={sd().color} bold>
                    {sd().char + " "}
                  </text>
                  <text fg="white">
                    {truncatePath(file.path, MAX_PATH_LEN)}
                  </text>
                  <text fg="gray">
                    {diffStr()}
                  </text>
                </box>
              );
            }}
          </For>
        </box>
      </Show>

      {/* Totals footer */}
      <Show when={context().files.length > 0}>
        <box height={1} paddingLeft={1}>
          <text fg="green">{`+${context().totalAdditions}`}</text>
          <text fg="gray">{" "}</text>
          <text fg="red">{`-${context().totalDeletions}`}</text>
        </box>
      </Show>
    </box>
  );
}
