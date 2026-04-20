/**
 * Detect the host terminal's background (and foreground) color using OSC 11/10.
 *
 * Sends xterm-compatible OSC queries to stdout and reads the response from stdin.
 * Must be called BEFORE the TUI framework takes over stdin/stdout.
 *
 * Supported by: iTerm2, kitty, Ghostty, Alacritty, WezTerm, foot, and most modern terminals.
 * Falls back to null when the terminal doesn't respond (e.g. raw Linux console).
 */

export interface DetectedColors {
  /** Background color as 0xRRGGBB */
  background: number;
  /** Foreground color as 0xRRGGBB */
  foreground: number;
}

/**
 * Parse an OSC 10/11 response like `\x1b]11;rgb:1a1a/1a1a/1a1a\x1b\\` or `\x1b]11;rgb:1a1a/1a1a/1a1a\x07`
 * into a 0xRRGGBB integer.
 *
 * The rgb values are 4-hex-digit (16-bit) per channel; we take the high byte.
 */
function parseOscColorResponse(data: string): number | null {
  // Match rgb:RRRR/GGGG/BBBB (4 hex digits per channel)
  const match = data.match(/rgb:([0-9a-fA-F]{2,4})\/([0-9a-fA-F]{2,4})\/([0-9a-fA-F]{2,4})/);
  if (!match) return null;

  const [, rHex, gHex, bHex] = match;
  if (!rHex || !gHex || !bHex) return null;

  // Take the high byte for 4-digit values, or use directly for 2-digit
  const r = rHex.length === 4 ? parseInt(rHex.slice(0, 2), 16) : parseInt(rHex, 16);
  const g = gHex.length === 4 ? parseInt(gHex.slice(0, 2), 16) : parseInt(gHex, 16);
  const b = bHex.length === 4 ? parseInt(bHex.slice(0, 2), 16) : parseInt(bHex, 16);

  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;

  return (r << 16) | (g << 8) | b;
}

/**
 * Query the host terminal for its background and foreground colors.
 *
 * Returns null if the terminal doesn't respond within the timeout.
 * Must be called before the TUI framework takes over stdin.
 */
export async function detectTerminalColors(timeoutMs = 200): Promise<DetectedColors | null> {
  // Don't attempt if not a TTY (piped, CI, etc.)
  if (!process.stdin.isTTY || !process.stdout.isTTY) return null;

  return new Promise<DetectedColors | null>((resolve) => {
    const wasRaw = process.stdin.isRaw;
    let resolved = false;
    let collected = '';

    // We need both bg (OSC 11) and fg (OSC 10)
    let background: number | null = null;
    let foreground: number | null = null;

    function finish() {
      if (resolved) return;
      resolved = true;

      // Restore stdin state
      process.stdin.removeListener('data', onData);
      process.stdin.setRawMode(wasRaw ?? false);
      process.stdin.pause();

      if (background !== null && foreground !== null) {
        resolve({ background, foreground });
      } else if (background !== null) {
        // Got bg but not fg — use white as default fg
        resolve({ background, foreground: 0xffffff });
      } else {
        resolve(null);
      }
    }

    function tryParse() {
      // Try to parse OSC 10 (fg) response
      if (foreground === null) {
        const fgMatch = collected.match(/\x1b\]10;([^\x1b\x07]*?)(?:\x1b\\|\x07)/);
        if (fgMatch?.[1]) {
          foreground = parseOscColorResponse(fgMatch[1]);
        }
      }

      // Try to parse OSC 11 (bg) response
      if (background === null) {
        const bgMatch = collected.match(/\x1b\]11;([^\x1b\x07]*?)(?:\x1b\\|\x07)/);
        if (bgMatch?.[1]) {
          background = parseOscColorResponse(bgMatch[1]);
        }
      }

      // If we have both, finish early
      if (background !== null && foreground !== null) {
        finish();
      }
    }

    function onData(data: Buffer) {
      collected += data.toString('utf-8');
      tryParse();
    }

    // Set up stdin to read the response
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', onData);

    // Send OSC 10 (query fg) and OSC 11 (query bg)
    // Use ST (\x1b\\) as terminator — widely supported
    process.stdout.write('\x1b]10;?\x1b\\\x1b]11;?\x1b\\');

    // Timeout: terminal didn't respond
    setTimeout(finish, timeoutMs);
  });
}
