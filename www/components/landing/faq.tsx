'use client';

import { useState } from 'react';

const faqs = [
  {
    q: 'What is Chofer?',
    a: 'Chofer is a terminal-native multiplexer for AI coding agents. It lets you run multiple Claude Code and Codex CLI instances across repositories in a single organized TUI. Think tmux, but purpose-built for AI agents.',
  },
  {
    q: 'How is it different from Conductor?',
    a: 'Conductor is a macOS GUI app. Chofer lives entirely in your terminal. No Electron, no WebView, no mouse required. Same concept -- parallel agents in isolated worktrees -- but built for developers who never leave the CLI.',
  },
  {
    q: 'What agents does it support?',
    a: 'Currently Claude Code (claude) and OpenAI Codex (codex). Chofer spawns them as raw CLI processes in PTYs -- it doesn\'t wrap or modify their behavior. Whatever your CLI can do, Chofer can orchestrate.',
  },
  {
    q: 'Is it open source?',
    a: 'Yes. MIT licensed. Built with Bun, Solid.js, and @opentui/solid. Contributions welcome.',
  },
  {
    q: 'What are the requirements?',
    a: 'Bun runtime, macOS or Linux. You\'ll need claude and/or codex CLIs installed and authenticated. Chofer manages the orchestration -- the agents handle their own auth.',
  },
] as const;

export function FAQ() {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <div className="space-y-0 border border-surface-border rounded-lg overflow-hidden">
      {faqs.map((faq, i) => (
        <div key={i} className={i > 0 ? 'border-t border-surface-border' : ''}>
          <button
            onClick={() => setOpenIndex(openIndex === i ? null : i)}
            className="w-full text-left px-5 py-4 flex items-start gap-3 hover:bg-surface transition-colors"
          >
            <span className="text-text-muted select-none shrink-0 mt-0.5">
              {openIndex === i ? '[-]' : '[+]'}
            </span>
            <span className="text-sm text-text-primary">{faq.q}</span>
          </button>
          {openIndex === i && (
            <div className="px-5 pb-4 pl-12">
              <p className="text-sm text-text-secondary leading-relaxed">
                <span className="text-text-muted mr-2">{'\u2514'}</span>
                {faq.a}
              </p>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
