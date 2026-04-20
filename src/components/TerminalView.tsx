/**
 * TerminalView -- renders live agent terminal output using OpenTUI's renderAfter pattern.
 *
 * Writes terminal cells directly to OptimizedBuffer for maximum performance.
 * Only dirty rows are re-rendered on incremental updates; full renders on tab switch.
 */

import { createEffect, on } from 'solid-js';
import { useRenderer } from '@opentui/solid';
import type { OptimizedBuffer, BoxRenderable, MouseEvent } from '@opentui/core';
import { useTerminal } from '../contexts/TerminalContext';
import { renderRow } from '../lib/cell-renderer';
import { getCachedRGBA } from '../lib/rgba-cache';
import { ptyService } from '../services';
import type { TerminalCell } from '../terminal/types';
import { getDefaultColors, rgbFromPacked } from '../terminal/terminal-colors';

export interface TerminalViewProps {
  agentId: string;
  width: number;
  height: number;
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

  // When agentId changes: clear stale row cache, resize new agent, force full re-render
  createEffect(
    on(
      () => props.agentId,
      () => {
        rowCache = [];
        if (props.width > 0 && props.height > 0) {
          ptyService.resizeAgent(props.agentId, props.width, props.height);
        }
        // Force the emulator to return a full update on next render
        const emulator = terminal.getEmulator(props.agentId);
        if (emulator) emulator.markFullDirty();
        setTimeout(() => renderer.requestRender(), 0);
      },
    ),
  );

  // Resize PTY + emulator when container dimensions change, then re-render
  createEffect(
    on(
      [() => props.width, () => props.height],
      ([cols, rows]) => {
        if (cols > 0 && rows > 0) {
          ptyService.resizeAgent(props.agentId, cols, rows);
        }
        // Reset row cache on resize since dimensions changed
        rowCache = [];
        setTimeout(() => renderer.requestRender(), 0);
      },
    ),
  );

  // ── Mouse scroll handler ─────────────────────────────────────
  const handleMouseScroll = function (this: BoxRenderable, event: MouseEvent) {
    const dir = event.scroll?.direction;
    if (!dir) return;
    const delta = event.scroll?.delta ?? 1;
    if (dir === 'up') {
      terminal.scrollBy(props.agentId, delta);
    } else if (dir === 'down') {
      terminal.scrollBy(props.agentId, -delta);
    }
  };

  // Track previous viewport offset to detect scroll position changes
  let prevViewportOffset = 0;

  // Compute the default background color RGBA once (from detected host colors)
  const defaultBgRgb = rgbFromPacked(getDefaultColors().background);
  const defaultBg = getCachedRGBA(defaultBgRgb.r, defaultBgRgb.g, defaultBgRgb.b);

  // Must be a regular function (not arrow) so `this` is bound to the BoxRenderable by renderAfter
  const renderTerminal = function (this: BoxRenderable, buffer: OptimizedBuffer) {
    const offsetX = this.screenX;
    const offsetY = this.screenY;
    const width = props.width;
    const height = props.height;

    const emulator = terminal.getEmulator(props.agentId);
    if (!emulator) {
      // No emulator: fill with default background
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          buffer.setCell(x + offsetX, y + offsetY, ' ', defaultBg, defaultBg, 0);
        }
      }
      return;
    }

    const scrollState = terminal.getScrollState(props.agentId);
    const viewportOffset = scrollState.viewportOffset;

    if (viewportOffset > 0) {
      // ── Scrolled up: compose view from scrollback + viewport ──
      // Force full update when scroll position changes to get complete viewport data
      if (viewportOffset !== prevViewportOffset) {
        emulator.markFullDirty();
        rowCache = [];
      }
      prevViewportOffset = viewportOffset;

      // Always force full when scrolled to get all viewport cells
      emulator.markFullDirty();
      const update = emulator.getDirtyUpdate(scrollState);

      const cols = Math.min(update.cols, width);
      const rows = Math.min(update.rows, height);
      const scrollbackLength = emulator.getScrollbackLength();
      const numScrollbackRows = Math.min(viewportOffset, rows);

      for (let y = 0; y < rows; y++) {
        let row: TerminalCell[] | null = null;

        if (y < numScrollbackRows) {
          // This row comes from scrollback
          const scrollbackIndex = scrollbackLength - viewportOffset + y;
          if (scrollbackIndex >= 0 && scrollbackIndex < scrollbackLength) {
            row = emulator.getScrollbackLine(scrollbackIndex);
          }
        } else {
          // This row comes from the viewport (shifted down)
          const viewportRow = y - numScrollbackRows;
          row = update.fullState?.cells[viewportRow] ?? null;
        }

        renderRow(buffer, row, y, cols, offsetX, offsetY, update.cursor, false, defaultBg);
      }

      // Fill remaining columns
      if (cols < width) {
        for (let y = 0; y < rows; y++) {
          for (let x = cols; x < width; x++) {
            buffer.setCell(x + offsetX, y + offsetY, ' ', defaultBg, defaultBg, 0);
          }
        }
      }

      // Fill remaining rows with default background
      for (let y = rows; y < height; y++) {
        for (let x = 0; x < width; x++) {
          buffer.setCell(x + offsetX, y + offsetY, ' ', defaultBg, defaultBg, 0);
        }
      }
      return;
    }

    // ── Live view (at bottom): use dirty tracking ──────────────
    prevViewportOffset = 0;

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

      renderRow(buffer, row, y, cols, offsetX, offsetY, update.cursor, isAtBottom, defaultBg);
    }

    // Fill remaining columns (cols < width) for each rendered row
    if (cols < width) {
      for (let y = 0; y < rows; y++) {
        for (let x = cols; x < width; x++) {
          buffer.setCell(x + offsetX, y + offsetY, ' ', defaultBg, defaultBg, 0);
        }
      }
    }

    // Fill remaining rows (rows < height) with default background
    for (let y = rows; y < height; y++) {
      for (let x = 0; x < width; x++) {
        buffer.setCell(x + offsetX, y + offsetY, ' ', defaultBg, defaultBg, 0);
      }
    }
  };

  return (
    <box
      width={props.width}
      height={props.height}
      renderAfter={renderTerminal}
      onMouseScroll={handleMouseScroll}
    />
  );
}
