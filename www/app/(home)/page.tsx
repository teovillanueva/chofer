import Link from 'next/link';
import { InstallCommand } from '@/components/landing/install-command';
import { FAQ } from '@/components/landing/faq';
import { gitConfig } from '@/lib/shared';

const ASCII_LOGO = `
 ██████╗██╗  ██╗ ██████╗ ███████╗███████╗██████╗
██╔════╝██║  ██║██╔═══██╗██╔════╝██╔════╝██╔══██╗
██║     ███████║██║   ██║█████╗  █████╗  ██████╔╝
██║     ██╔══██║██║   ██║██╔══╝  ██╔══╝  ██╔══██╗
╚██████╗██║  ██║╚██████╔╝██║     ███████╗██║  ██║
 ╚═════╝╚═╝  ╚═╝ ╚═════╝╚═╝     ╚══════╝╚═╝  ╚═╝`.trim();

const TERMINAL_PREVIEW = `┌─ chofer ──────────────────────────────────────────────────┐
│ repos          │ [1] api-server > claude ████████░░ working │
│ ┬ api-server   │                                            │
│ ├─ feat/auth   │  Analyzing authentication middleware...     │
│ │  ├ claude [*] │  > Reading src/middleware/auth.ts           │
│ │  └ codex  [*] │  > Identified 3 security improvements      │
│ └─ fix/perf    │                                            │
│    └ claude [*] │──────────────────────────────────────────── │
│ ┬ web-app      │ [2] api-server > codex  ████████░░ working │
│ └─ redesign    │                                            │
│    └ claude [ ] │  Writing unit tests for auth module...     │
│                │  > Created test/auth.test.ts (47 tests)    │
│                │  > Running test suite... 45/47 passing     │
├────────────────┼────────────────────────────────────────────│
│ ^K command     │ alt+1..9 switch tabs   alt+← → navigate   │
└────────────────┴────────────────────────────────────────────┘`;

const features = [
  {
    icon: '>>',
    title: 'Parallel agents',
    desc: 'Run multiple Claude Code and Codex instances simultaneously. Each agent gets its own PTY.',
  },
  {
    icon: '<>',
    title: 'Git worktree isolation',
    desc: 'Every session creates an isolated worktree. Agents never step on each other\'s code.',
  },
  {
    icon: '[]',
    title: 'Terminal native',
    desc: 'No GUI, no browser, no Electron. Pure terminal UI built on Solid.js and OpenTUI.',
  },
  {
    icon: '{}',
    title: 'Session management',
    desc: 'Organize work by repository and session. Resume where you left off. SQLite-backed persistence.',
  },
  {
    icon: '^K',
    title: 'Command palette',
    desc: 'Fast keyboard-driven command palette. Create repos, sessions, agents -- all without touching a mouse.',
  },
  {
    icon: '//',
    title: 'Open source',
    desc: 'MIT licensed. Built with Bun, Solid.js, and @opentui/solid. Fork it, hack it, make it yours.',
  },
];

const steps = [
  {
    num: '01',
    title: 'Add your repositories',
    desc: 'Clone repos via URL. Chofer stores them at ~/.chofer/repositories/ and tracks everything in SQLite.',
  },
  {
    num: '02',
    title: 'Create sessions',
    desc: 'Each session creates an isolated git worktree -- a clean branch for your agents to work in.',
  },
  {
    num: '03',
    title: 'Spawn agents',
    desc: 'Spin up Claude Code or Codex agents. They launch instantly in the session\'s worktree as real PTY processes.',
  },
  {
    num: '04',
    title: 'Monitor & merge',
    desc: 'Watch agents work in real-time across tabs. Review changes, merge branches, repeat.',
  },
];

export default function HomePage() {
  return (
    <main className="min-h-screen">
      {/* Nav */}
      <nav className="sticky top-0 z-50 border-b border-surface-border bg-[#0a0a0a]/90 backdrop-blur-sm">
        <div className="max-w-5xl mx-auto px-6 h-14 flex items-center justify-between">
          <Link href="/" className="text-sm text-text-primary hover:text-terminal-green transition-colors">
            {'> chofer'}
          </Link>
          <div className="flex items-center gap-6 text-xs">
            <Link href="/docs" className="text-text-secondary hover:text-text-primary transition-colors">
              docs
            </Link>
            <a
              href={`https://github.com/${gitConfig.user}/${gitConfig.repo}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-text-secondary hover:text-text-primary transition-colors"
            >
              github
            </a>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="pt-24 pb-20 px-6">
        <div className="max-w-5xl mx-auto text-center">
          <pre className="ascii-art text-terminal-green mx-auto inline-block text-left" aria-label="Chofer">
            {ASCII_LOGO}
          </pre>
          <p className="mt-6 text-lg text-text-primary">
            Your AI agents&apos; designated driver.
          </p>
          <p className="mt-3 text-sm text-text-secondary max-w-lg mx-auto leading-relaxed">
            A terminal-native multiplexer for managing multiple AI coding agents
            across repositories in parallel. Like Conductor, but for people who
            never leave the terminal.
          </p>
          <div className="mt-10">
            <InstallCommand />
          </div>
          <div className="mt-8 flex items-center justify-center gap-4 text-xs">
            <Link
              href="/docs"
              className="px-5 py-2.5 bg-terminal-green text-[#0a0a0a] rounded font-medium hover:bg-terminal-green-dim transition-colors"
            >
              get started
            </Link>
            <a
              href={`https://github.com/${gitConfig.user}/${gitConfig.repo}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-5 py-2.5 border border-surface-border text-text-secondary rounded hover:text-text-primary hover:border-text-muted transition-colors"
            >
              view source
            </a>
          </div>
        </div>
      </section>

      {/* Terminal Preview */}
      <section className="pb-24 px-6">
        <div className="max-w-4xl mx-auto">
          <div className="bg-surface border border-surface-border rounded-lg overflow-hidden">
            <div className="flex items-center gap-2 px-4 py-2.5 border-b border-surface-border">
              <span className="w-2.5 h-2.5 rounded-full bg-terminal-red/60" />
              <span className="w-2.5 h-2.5 rounded-full bg-terminal-amber/60" />
              <span className="w-2.5 h-2.5 rounded-full bg-terminal-green/60" />
              <span className="ml-3 text-[10px] text-text-muted">chofer ~ main</span>
            </div>
            <pre className="p-4 text-[11px] leading-relaxed text-text-secondary overflow-x-auto">
              {TERMINAL_PREVIEW}
            </pre>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-24 px-6 border-t border-surface-border">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-16">
            <span className="text-xs text-text-muted tracking-widest uppercase">features</span>
            <h2 className="mt-3 text-xl text-text-primary">
              Everything you need. Nothing you don&apos;t.
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map((f) => (
              <div
                key={f.title}
                className="p-5 rounded-lg border border-surface-border bg-surface hover:border-text-muted/30 transition-colors"
              >
                <span className="text-terminal-green text-sm">{f.icon}</span>
                <h3 className="mt-3 text-sm text-text-primary">{f.title}</h3>
                <p className="mt-2 text-xs text-text-secondary leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-24 px-6 border-t border-surface-border">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-16">
            <span className="text-xs text-text-muted tracking-widest uppercase">how it works</span>
            <h2 className="mt-3 text-xl text-text-primary">
              Four steps to parallel agents
            </h2>
          </div>
          <div className="space-y-8">
            {steps.map((s) => (
              <div key={s.num} className="flex gap-6 items-start">
                <span className="text-terminal-green text-sm shrink-0 mt-0.5 w-6">
                  {s.num}
                </span>
                <div>
                  <h3 className="text-sm text-text-primary">{s.title}</h3>
                  <p className="mt-1.5 text-xs text-text-secondary leading-relaxed">{s.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="py-24 px-6 border-t border-surface-border">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-16">
            <span className="text-xs text-text-muted tracking-widest uppercase">faq</span>
            <h2 className="mt-3 text-xl text-text-primary">
              Frequently asked questions
            </h2>
          </div>
          <FAQ />
        </div>
      </section>

      {/* CTA */}
      <section className="py-24 px-6 border-t border-surface-border">
        <div className="max-w-3xl mx-auto text-center">
          <pre className="text-terminal-green text-xs mb-6" aria-hidden="true">
{`  ┌──────────────────────────────────┐
  │  ready to take your agents for   │
  │  a spin?                         │
  └──────────────────────────────────┘`}
          </pre>
          <div className="flex items-center justify-center gap-4 text-xs">
            <Link
              href="/docs"
              className="px-5 py-2.5 bg-terminal-green text-[#0a0a0a] rounded font-medium hover:bg-terminal-green-dim transition-colors"
            >
              read the docs
            </Link>
            <a
              href={`https://github.com/${gitConfig.user}/${gitConfig.repo}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-5 py-2.5 border border-surface-border text-text-secondary rounded hover:text-text-primary hover:border-text-muted transition-colors"
            >
              star on github
            </a>
          </div>
        </div>
      </section>

      {/* Inspiration */}
      <section className="py-24 px-6 border-t border-surface-border">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-16">
            <span className="text-xs text-text-muted tracking-widest uppercase">standing on the shoulders of</span>
            <h2 className="mt-3 text-xl text-text-primary">
              Inspiration &amp; references
            </h2>
            <p className="mt-3 text-xs text-text-secondary max-w-md mx-auto leading-relaxed">
              Chofer wouldn&apos;t exist without these incredible projects.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              {
                name: 'Conductor',
                url: 'https://conductor.build',
                desc: 'The original parallel AI agent orchestrator. Chofer is its terminal-native counterpart.',
              },
              {
                name: 'OpenCode',
                url: 'https://opencode.ai',
                desc: 'Terminal-first AI coding assistant with a beautifully minimal TUI.',
              },
              {
                name: 'OpenTUI',
                url: 'https://opentui.com',
                desc: 'The Solid.js terminal UI framework that powers Chofer\'s interface.',
              },
              {
                name: 'openmux',
                url: 'https://github.com/pavi2410/openmux',
                desc: 'Open-source terminal multiplexer for AI agents. Key reference implementation.',
              },
            ].map((project) => (
              <a
                key={project.name}
                href={project.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group p-4 rounded-lg border border-surface-border bg-surface hover:border-terminal-green/30 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <span className="text-terminal-green text-xs">{'>'}</span>
                  <span className="text-sm text-text-primary group-hover:text-terminal-green transition-colors">
                    {project.name}
                  </span>
                  <span className="text-text-muted text-[10px] ml-auto group-hover:text-text-secondary transition-colors">
                    {'->'}
                  </span>
                </div>
                <p className="mt-2 text-xs text-text-secondary leading-relaxed pl-5">
                  {project.desc}
                </p>
              </a>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-surface-border py-8 px-6">
        <div className="max-w-5xl mx-auto flex flex-col gap-4 text-xs text-text-muted">
          <div className="flex items-center justify-center gap-1.5 flex-wrap">
            <span className="text-text-muted">{'// '}built with</span>
            {[
              { name: 'TypeScript', url: 'https://typescriptlang.org' },
              { name: 'Zig', url: 'https://ziglang.org' },
              { name: 'Bun', url: 'https://bun.sh' },
              { name: 'Solid.js', url: 'https://solidjs.com' },
              { name: 'OpenTUI', url: 'https://opentui.com' },
              { name: 'SQLite', url: 'https://sqlite.org' },
            ].map((tech, i) => (
              <span key={tech.name} className="flex items-center gap-1.5">
                {i > 0 && <span className="text-text-muted">+</span>}
                <a
                  href={tech.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-text-secondary hover:text-terminal-green transition-colors"
                >
                  {tech.name}
                </a>
              </span>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <span>
              {'<3 '}
              <a
                href={`https://github.com/${gitConfig.user}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-text-secondary hover:text-text-primary transition-colors"
              >
                @{gitConfig.user}
              </a>
            </span>
            <div className="flex items-center gap-6">
              <Link href="/docs" className="hover:text-text-secondary transition-colors">
                docs
              </Link>
              <a
                href={`https://github.com/${gitConfig.user}/${gitConfig.repo}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-text-secondary transition-colors"
              >
                github
              </a>
            </div>
          </div>
        </div>
      </footer>
    </main>
  );
}
