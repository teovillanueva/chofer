/**
 * TerminalView -- renders live agent terminal output using OpenTUI's renderAfter pattern.
 *
 * Writes terminal cells directly to OptimizedBuffer for maximum performance.
 * Only dirty rows are re-rendered on incremental updates; full renders on tab switch.
 */

import { createEffect, on } from 'solid-js';
import { useRenderer } from '@opentui/solid';
import type { OptimizedBuffer } from '@opentui/core';
import { useTerminal } from '../contexts/TerminalContext';
import { renderRow } from '../lib/cell-renderer';
import { BLACK } from '../lib/rgba-cache';
import type { TerminalCell } from '../terminal/types';

export interface TerminalViewProps {
  agentId: string;
  width: number;
  height: number;
  offsetX?: number;
  offsetY?: number;
}

export function TerminalView(props: TerminalViewProps) {
  const renderer = useRenderer();
  const terminal = useTerminal();

  // Row cache: stores last-seen row data per screen row.
  // Filled on full updates (e.g. tab switch), used for non-dirty rows on incremental updates.
  let rowCache: (TerminalCell[] | null)[] = [];

  // Trigger OpenTUI re-render when terminal version changes
  createEffect(
    on(
      () => terminal.getAgentVersion(props.agentId),
      () => renderer.requestRender(),
    ),
  );

  // Also re-render on resize (macrotask defer to ensure emulator resize arrives first)
  createEffect(
    on(
      [() => props.width, () => props.height],
      () => {
        // Reset row cache on resize since dimensions changed
        rowCache = [];
        setTimeout(() => renderer.requestRender(), 0);
      },
    ),
  );

  const renderTerminal = (buffer: OptimizedBuffer) => {
    const offsetX = props.offsetX ?? 0;
    const offsetY = props.offsetY ?? 0;
    const width = props.width;
    const height = props.height;

    const emulator = terminal.getEmulator(props.agentId);
    if (!emulator) {
      // No emulator: fill with black
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          buffer.setCell(x + offsetX, y + offsetY, ' ', BLACK, BLACK, 0);
        }
      }
      return;
    }

    const scrollState = terminal.getScrollState(props.agentId);
    const update = emulator.getDirtyUpdate(scrollState);

    const rows = Math.min(update.rows, height);
    const cols = Math.min(update.cols, width);
    const isAtBottom = scrollState.isAtBottom;

    // Ensure rowCache has correct size
    if (rowCache.length !== rows) {
      rowCache = new Array<TerminalCell[] | null>(rows).fill(null);
    }

    for (let y = 0; y < rows; y++) {
      let row: TerminalCell[] | null;

      if (update.isFull) {
        // Full update: render every row from fullState
        row = update.fullState?.cells[y] ?? null;
        rowCache[y] = row;
      } else {
        // Incremental update: render dirty rows, re-render cached rows for non-dirty
        const dirtyRow = update.dirtyRows.get(y);
        if (dirtyRow) {
          row = dirtyRow;
          rowCache[y] = dirtyRow;
        } else {
          row = rowCache[y] ?? null;
        }
      }

      renderRow(buffer, row, y, cols, offsetX, offsetY, update.cursor, isAtBottom);
    }

    // Fill remaining columns (cols < width) for each rendered row
    if (cols < width) {
      for (let y = 0; y < rows; y++) {
        for (let x = cols; x < width; x++) {
          buffer.setCell(x + offsetX, y + offsetY, ' ', BLACK, BLACK, 0);
        }
      }
    }

    // Fill remaining rows (rows < height) with black
    for (let y = rows; y < height; y++) {
      for (let x = 0; x < width; x++) {
        buffer.setCell(x + offsetX, y + offsetY, ' ', BLACK, BLACK, 0);
      }
    }
  };

  return (
    <box
      width={props.width}
      height={props.height}
      renderAfter={renderTerminal}
    />
  );
}
