import { Show, createEffect } from "solid-js";
import { useKeyboard as useOpenTUIKeyboard, useTerminalDimensions } from "@opentui/solid";
import type { KeyEvent } from "@opentui/core";

interface ConfirmDialogProps {
  show: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog(props: ConfirmDialogProps) {
  const dimensions = useTerminalDimensions();

  const overlayWidth = () => Math.min(50, dimensions().width - 6);
  const overlayX = () => Math.floor((dimensions().width - overlayWidth()) / 2);
  const overlayY = () => Math.max(1, Math.floor(dimensions().height * 0.3));

  // Guard: skip first keypress after opening to avoid the Enter
  // from the command palette triggering immediate confirmation
  let ready = false;
  createEffect(() => {
    if (props.show) {
      ready = false;
      setTimeout(() => { ready = true; }, 50);
    } else {
      ready = false;
    }
  });

  useOpenTUIKeyboard((e: KeyEvent) => {
    if (!props.show || !ready) return;
    e.preventDefault();

    if (e.name === "return" || e.name === "y") {
      props.onConfirm();
      return;
    }

    if (e.name === "escape" || e.name === "n") {
      props.onCancel();
      return;
    }
  });

  return (
    <Show when={props.show}>
      <box
        position="absolute"
        left={overlayX()}
        top={overlayY()}
        width={overlayWidth()}
        height={5}
        border={true}
        borderStyle="round"
        borderColor="yellow"
        backgroundColor="#1a1a1a"
        zIndex={300}
        title={` ${props.title} `}
        titleAlignment="left"
      >
        <box paddingLeft={1} paddingRight={1} flexDirection="column">
          <text fg="white">{props.message}</text>
          <box height={1} />
          <box flexDirection="row">
            <text fg="yellow" bold>{"[Y]"}</text>
            <text fg="gray">{" confirm  "}</text>
            <text fg="gray" bold>{"[N/Esc]"}</text>
            <text fg="gray">{" cancel"}</text>
          </box>
        </box>
      </box>
    </Show>
  );
}
