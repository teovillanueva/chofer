import { render } from "@opentui/solid";
import { App } from "./App";
import { ptyService } from "./services";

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
