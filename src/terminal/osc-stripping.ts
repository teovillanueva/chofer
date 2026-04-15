/**
 * OSC sequence stripping.
 *
 * Strips problematic OSC sequences before feeding data to the
 * native terminal emulator. Title, CWD, notification, and color
 * set sequences are removed; all other sequences pass through.
 */

/**
 * Strip OSC sequences that cause flash/flicker or unwanted state mutations.
 *
 * Stripped: OSC 0/1/2 (title), OSC 7 (cwd), OSC 9 (notification),
 *           OSC 10/11/12 (color set), OSC 22/23 (icon/title stack),
 *           OSC 777 (notification).
 *
 * Preserved: Color query sequences (OSC 10/11/12 with '?'), all other OSC,
 *            CSI, and other escape sequences.
 */
export function stripProblematicOscSequences(text: string): string {
  const ESC = '\x1b';
  const BEL = '\x07';
  const stripCodes = new Set([0, 1, 2, 7, 9, 10, 11, 12, 22, 23, 777]);

  let result = '';
  let i = 0;

  while (i < text.length) {
    if (text[i] === ESC && i + 1 < text.length && text[i + 1] === ']') {
      let pos = i + 2;
      let codeStr = '';

      while (pos < text.length && /\d/.test(text[pos]!)) {
        codeStr += text[pos];
        pos++;
      }

      const code = parseInt(codeStr, 10);

      if (codeStr.length > 0 && stripCodes.has(code)) {
        const isColorCode = code === 10 || code === 11 || code === 12;

        // Keep color query sequences (OSC 10/11/12 with '?')
        if (isColorCode && pos < text.length && text[pos] === ';') {
          if (pos + 1 < text.length && text[pos + 1] === '?') {
            result += text[i];
            i++;
            continue;
          }
        }

        // Skip to end of OSC (BEL or ST)
        while (pos < text.length) {
          if (text[pos] === BEL) {
            i = pos + 1;
            break;
          }
          if (text[pos] === ESC && pos + 1 < text.length && text[pos + 1] === '\\') {
            i = pos + 2;
            break;
          }
          pos++;
        }

        if (i > pos - 1) {
          continue;
        }
      }
    }

    result += text[i];
    i++;
  }

  return result;
}
