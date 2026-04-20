'use client';

import { useState } from 'react';

const installMethods = [
  { label: 'curl', command: 'curl -fsSL https://chofer.dev/install | bash' },
  { label: 'bun', command: 'bun install -g chofer' },
  { label: 'npm', command: 'npm install -g chofer' },
  { label: 'brew', command: 'brew install teovillanueva/tap/chofer' },
] as const;

export function InstallCommand() {
  const [active, setActive] = useState(0);
  const [copied, setCopied] = useState(false);

  const method = installMethods[active];
  if (!method) return null;

  function handleCopy() {
    if (!method) return;
    navigator.clipboard.writeText(method.command);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="w-full max-w-xl mx-auto">
      <div className="flex gap-0 border-b border-surface-border">
        {installMethods.map((m, i) => (
          <button
            key={m.label}
            onClick={() => { setActive(i); setCopied(false); }}
            className={`px-4 py-2 text-xs transition-colors ${
              i === active
                ? 'text-terminal-green border-b-2 border-terminal-green -mb-px'
                : 'text-text-muted hover:text-text-secondary'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>
      <div
        className="mt-3 flex items-center gap-3 bg-surface rounded-lg border border-surface-border px-4 py-3 group cursor-pointer"
        onClick={handleCopy}
      >
        <span className="text-terminal-green select-none">$</span>
        <code className="flex-1 text-sm text-text-primary truncate">
          {method.command}
        </code>
        <button
          className="text-text-muted hover:text-text-primary transition-colors text-xs shrink-0"
          aria-label="Copy to clipboard"
        >
          {copied ? '[copied]' : '[copy]'}
        </button>
      </div>
    </div>
  );
}
