import { Show } from "solid-js";
import { SessionProvider, useSession } from "./contexts/SessionContext";
import { TerminalProvider } from "./contexts/TerminalContext";
import { CommandProvider, useCommands } from "./commands";
import { Home } from "./components/Home";
import { Sidebar } from "./components/Sidebar";
import { ContentArea } from "./components/ContentArea";
import { GitPanel } from "./components/GitPanel";
import { StatusBar } from "./components/StatusBar";
import { CommandPalette } from "./components/CommandPalette";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { useTerminalDimensions } from "@opentui/solid";

function AppLayout() {
  const dimensions = useTerminalDimensions();
  const session = useSession();
  const commands = useCommands();

  return (
    <box
      width={dimensions().width}
      height={dimensions().height}
      flexDirection="column"
      padding={1}
      gap={1}
    >
      <Show
        when={session.state.activeSessionId}
        fallback={<Home />}
      >
        {/* Main area: sidebar + content + git panel */}
        <box flexDirection="row" flexGrow={1} gap={1}>
          <Sidebar />
          <ContentArea />
          <Show when={session.state.gitPanelVisible && session.activeSession}>
            <GitPanel sessionPath={session.activeSession!.path} />
          </Show>
        </box>

        {/* Status bar */}
        <StatusBar />
      </Show>

      {/* Overlays */}
      <CommandPalette
        commands={commands.paletteCommands()}
        show={commands.paletteOpen()}
        initialBreadcrumb={commands.paletteBreadcrumb()}
        inputMode={commands.paletteInputMode()}
        onSelect={commands.executeCommand}
        onClose={commands.closePalette}
      />

      <ConfirmDialog
        show={commands.confirm().show}
        title={commands.confirm().title}
        message={commands.confirm().message}
        onConfirm={commands.handleConfirm}
        onCancel={commands.closeConfirm}
      />

      {/* Busy overlay */}
      <Show when={session.state.busy.busy}>
        <box
          position="absolute"
          left={Math.floor((dimensions().width - 40) / 2)}
          top={Math.floor(dimensions().height * 0.4)}
          width={40}
          height={3}
          border={true}
          borderStyle="round"
          borderColor="cyan"
          backgroundColor="#1a1a1a"
          zIndex={400}
          alignItems="center"
          justifyContent="center"
        >
          <text fg="cyan">{session.state.busy.message}</text>
        </box>
      </Show>

      {/* Toast */}
      <Show when={commands.toast()}>
        <box
          position="absolute"
          left={Math.floor((dimensions().width - 50) / 2)}
          top={dimensions().height - 4}
          width={50}
          height={3}
          border={true}
          borderStyle="round"
          borderColor="red"
          backgroundColor="#1a1a1a"
          zIndex={500}
          alignItems="center"
          justifyContent="center"
        >
          <text fg="red">{commands.toast()}</text>
        </box>
      </Show>
    </box>
  );
}

export function App() {
  return (
    <SessionProvider>
      <TerminalProvider>
        <CommandProvider>
          <AppLayout />
        </CommandProvider>
      </TerminalProvider>
    </SessionProvider>
  );
}
