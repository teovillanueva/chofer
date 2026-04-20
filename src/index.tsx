import { render } from "@opentui/solid";
import { App } from "./App";
import { ptyService } from "./services";
import { detectTerminalColors } from "./lib/detect-terminal-colors";
import { setDetectedColors } from "./terminal";

async function main() {
  // Detect host terminal colors BEFORE TUI takes over stdin/stdout
  const colors = await detectTerminalColors();
  if (colors) {
    setDetectedColors(colors.foreground, colors.background);
  }

  // Clean up orphaned processes from previous crash (LIFE-04 / startup safety)
  ptyService.cleanupOrphans();

  // Register exit handlers (LIFE-04)
  let cleanupCalled = false;
  function cleanup() {
    if (cleanupCalled) return;
    cleanupCalled = true;
    ptyService.killAllAgents();
  }

  process.on("SIGINT", () => { cleanup(); process.exit(0); });
  process.on("SIGTERM", () => { cleanup(); process.exit(0); });
  process.on("exit", cleanup); // Synchronous fallback

  render(() => <App />);
}

main();
