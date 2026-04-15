/**
 * Terminal color palette and utilities.
 *
 * Provides the standard 256-color palette used as default colors
 * when the native emulator reports (0,0,0) for fg/bg.
 */

import type { RGB } from './types.ts';

/** Terminal color scheme. */
export interface TerminalColors {
  /** Foreground color in 0xRRGGBB format. */
  foreground: number;
  /** Background color in 0xRRGGBB format. */
  background: number;
  /** 256-color palette, each in 0xRRGGBB format. */
  palette: number[];
  /** True if using fallback defaults. */
  isDefault: boolean;
}

/** Extract RGB components from a 0xRRGGBB color value. */
export function rgbFromPacked(color: number): RGB {
  return {
    r: (color >> 16) & 0xff,
    g: (color >> 8) & 0xff,
    b: color & 0xff,
  };
}

/**
 * Generate the standard 256-color palette.
 * Colors 0-15:   ANSI base colors
 * Colors 16-231: 6x6x6 color cube
 * Colors 232-255: Grayscale ramp
 */
function generate256Palette(): number[] {
  const palette: number[] = [];

  // Colors 0-15: ANSI colors
  const base16 = [
    0x000000, 0xcd0000, 0x00cd00, 0xcdcd00,
    0x0000ee, 0xcd00cd, 0x00cdcd, 0xe5e5e5,
    0x7f7f7f, 0xff0000, 0x00ff00, 0xffff00,
    0x5c5cff, 0xff00ff, 0x00ffff, 0xffffff,
  ];
  for (let i = 0; i < 16; i++) {
    palette.push(base16[i]!);
  }

  // Colors 16-231: 6x6x6 color cube
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        const rv = r ? 55 + r * 40 : 0;
        const gv = g ? 55 + g * 40 : 0;
        const bv = b ? 55 + b * 40 : 0;
        palette.push((rv << 16) | (gv << 8) | bv);
      }
    }
  }

  // Colors 232-255: Grayscale ramp
  for (let i = 0; i < 24; i++) {
    const v = 8 + i * 10;
    palette.push((v << 16) | (v << 8) | v);
  }

  return palette;
}

/** Get default terminal colors (white on black, standard 256-palette). */
export function getDefaultColors(): TerminalColors {
  return {
    foreground: 0xffffff,
    background: 0x000000,
    palette: generate256Palette(),
    isDefault: true,
  };
}
