import React, { useEffect, useId, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { Pricing, TEAM_PRIVACY_NOTE, Waitlist } from "./pricing-team";
import "./index.css";

type Page = "home" | "docs" | "pricing" | "privacy" | "security";

interface DemoPayload {
  timeline: string;
}

const PAGE_PATHS: Record<Page, string> = {
  home: "",
  docs: "docs",
  pricing: "pricing",
  privacy: "privacy",
  security: "security",
};

const SHOW_PRICING_AND_TEAM = ["1", "true", "yes"].includes(
  (process.env.BUN_PUBLIC_SHOW_PRICING_AND_TEAM ?? "").trim().toLowerCase(),
);

const NAV: Array<{ page: Page; label: string }> = [
  { page: "home", label: "Product" },
  { page: "docs", label: "Docs" },
  ...(SHOW_PRICING_AND_TEAM ? [{ page: "pricing" as const, label: "Pricing" }] : []),
  { page: "privacy", label: "Privacy" },
];

const INSTALL_CMD = "bunx am-prayer";
const SITE_VERSION = "0.1.2";

function isRoutedPage(segment: string | undefined): segment is Exclude<Page, "home"> {
  return segment === "docs" || segment === "pricing" || segment === "privacy" || segment === "security";
}

function siteRoot(pathname = window.location.pathname): string {
  const parts = pathname.split("/").filter(Boolean);
  const last = parts[parts.length - 1];
  if (isRoutedPage(last)) {
    parts.pop();
  }
  return parts.length === 0 ? "/" : `/${parts.join("/")}/`;
}

function hrefFor(page: Page): string {
  const root = siteRoot();
  const suffix = PAGE_PATHS[page];
  return suffix ? `${root}${suffix}` : root;
}

function pageFromPath(pathname: string): Page {
  const last = pathname.split("/").filter(Boolean).at(-1);
  if (last === "pricing" && !SHOW_PRICING_AND_TEAM) return "home";
  if (isRoutedPage(last)) return last;
  return "home";
}

function assetUrl(name: string): string {
  return `${siteRoot()}${name}`;
}

function githubRepoUrl(): string | null {
  const repo = (process.env.BUN_PUBLIC_GITHUB_REPOSITORY ?? "").trim();
  return repo ? `https://github.com/${repo}` : "https://github.com/geoffsee/am-prayer";
}

function BrandLineField({ opacity = 1 }: { opacity?: number }) {
  const uid = useId().replace(/:/g, "");
  const W = 1280;
  const H = 720;
  const intercepts = [80, 160, 240, 320, 400, 480, 560, 640, 720];
  const slope = 0.38;
  const palettes: [string, string, string][] = [
    ["#042a32", "#0a5c66", "#0e8a92"],
    ["#053038", "#0c6a72", "#12a0a6"],
    ["#063840", "#0d7a82", "#18b8b4"],
    ["#074248", "#0f8c90", "#22ccc4"],
    ["#084a50", "#12a09a", "#2ed8ce"],
    ["#095258", "#14b0a8", "#3ee4d8"],
    ["#0a5a60", "#00c4bc", "#4af0e4"],
    ["#0b6268", "#00d4cc", "#5ef5ec"],
    ["#0c6a70", "#14e0d8", "#7afff6"],
  ];
  const x1 = -200;
  const x2 = W + 200;

  return (
    <div className="line-field" aria-hidden style={{ opacity }}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" width="100%" height="100%">
        <defs>
          {intercepts.map((y0, i) => {
            const y1 = y0 + (x1 - 0) * slope;
            const y2 = y0 + (x2 - 0) * slope;
            const [deep, mid, bright] = palettes[i]!;
            const dur = `${9 + i * 1.7}s`;
            const delay = `${-i * 1.3}s`;
            return (
              <linearGradient
                key={`g-${y0}`}
                id={`${uid}-line-${i}`}
                gradientUnits="userSpaceOnUse"
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
              >
                <stop offset="0%" stopColor={deep}>
                  <animate attributeName="stop-color" values={`${deep};${mid};${deep}`} dur={dur} begin={delay} repeatCount="indefinite" />
                  <animate attributeName="offset" values="-0.2;0.4;1.2" dur={dur} begin={delay} repeatCount="indefinite" />
                </stop>
                <stop offset="50%" stopColor={mid}>
                  <animate attributeName="stop-color" values={`${mid};${bright};${mid}`} dur={dur} begin={delay} repeatCount="indefinite" />
                  <animate attributeName="offset" values="0.15;0.55;0.95" dur={dur} begin={delay} repeatCount="indefinite" />
                </stop>
                <stop offset="100%" stopColor={bright}>
                  <animate attributeName="stop-color" values={`${bright};${mid};${bright}`} dur={dur} begin={delay} repeatCount="indefinite" />
                  <animate attributeName="offset" values="0.5;1.1;1.8" dur={dur} begin={delay} repeatCount="indefinite" />
                </stop>
              </linearGradient>
            );
          })}
        </defs>
        {intercepts.map((y0, i) => {
          const y1 = y0 + (x1 - 0) * slope;
          const y2 = y0 + (x2 - 0) * slope;
          return (
            <line
              key={y0}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={`url(#${uid}-line-${i})`}
              strokeWidth={2.8 + (i % 3) * 0.45}
              strokeLinecap="butt"
            />
          );
        })}
      </svg>
    </div>
  );
}

function GithubIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
      <path
        fill="currentColor"
        d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82A7.65 7.65 0 0 1 8 3.87c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"
      />
    </svg>
  );
}

function MenuIcon({ open }: { open: boolean }) {
  return open ? (
    <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden>
      <path fill="currentColor" d="M3.2 2.1 8 6.9l4.8-4.8 1.1 1.1L9.1 8l4.8 4.8-1.1 1.1L8 9.1l-4.8 4.8-1.1-1.1L6.9 8 2.1 3.2z" />
    </svg>
  ) : (
    <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden>
      <path fill="currentColor" d="M2 3.5h12v1.3H2zm0 4h12v1.3H2zm0 4h12v1.3H2z" />
    </svg>
  );
}

function CopyIcon({ copied }: { copied: boolean }) {
  return copied ? (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
      <path fill="currentColor" d="M6.2 11.2 3.4 8.4l1.1-1.1 1.7 1.7 5.3-5.3 1.1 1.1z" />
    </svg>
  ) : (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
      <path
        fill="currentColor"
        d="M5 1.5h7A1.5 1.5 0 0 1 13.5 3v8h-1.2V3.2H5zm-2 3h7A1.5 1.5 0 0 1 11.5 6v7A1.5 1.5 0 0 1 10 14.5H3A1.5 1.5 0 0 1 1.5 13V6A1.5 1.5 0 0 1 3 4.5zm0 1.2A.3.3 0 0 0 2.7 6v7a.3.3 0 0 0 .3.3h7a.3.3 0 0 0 .3-.3V6a.3.3 0 0 0-.3-.3z"
      />
    </svg>
  );
}

function riseClass(delay?: 1 | 2 | 3): string {
  return delay ? `hero-rise hero-rise-delay-${delay}` : "hero-rise";
}

function onHeroRiseEnd(event: React.AnimationEvent<HTMLDivElement>) {
  if (event.target !== event.currentTarget) return;
  event.currentTarget.classList.add("hero-rise-done");
}

function SectionLabel({ children }: { children: string }) {
  return (
    <p className="section-label">
      <span className="rule" />
      <span>{children}</span>
    </p>
  );
}

function CopyCmd() {
  const [copied, setCopied] = useState(false);

  return (
    <div className="cmd glass">
      <span className="prompt">$</span>
      <span>{INSTALL_CMD}</span>
      <button
        type="button"
        className="copy-btn"
        aria-label="Copy install command"
        onClick={() => {
          void navigator.clipboard.writeText(INSTALL_CMD);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        }}
      >
        <CopyIcon copied={copied} />
      </button>
    </div>
  );
}

function App() {
  const [page, setPage] = useState<Page>(() => pageFromPath(window.location.pathname));
  const [mobileOpen, setMobileOpen] = useState(false);
  const githubUrl = githubRepoUrl();

  useEffect(() => {
    const last = window.location.pathname.split("/").filter(Boolean).at(-1);
    if (last === "pricing" && !SHOW_PRICING_AND_TEAM) {
      window.history.replaceState({}, "", hrefFor("home"));
      setPage("home");
    }
    const onPop = () => setPage(pageFromPath(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = (next: Page) => {
    window.history.pushState({}, "", hrefFor(next));
    setPage(next);
    setMobileOpen(false);
    window.scrollTo(0, 0);
  };

  const header = (
    <header className="top">
      <div className="top-inner">
        <a
          className="brand"
          href={hrefFor("home")}
          aria-label="am-prayer home"
          onClick={(event) => {
            event.preventDefault();
            go("home");
          }}
        >
          <span className="brand-mark">am-prayer</span>
        </a>
        <nav className="nav-links" aria-label="Primary">
          {NAV.map((item) => (
            <a
              key={item.page}
              href={hrefFor(item.page)}
              className={page === item.page ? "active" : ""}
              onClick={(event) => {
                event.preventDefault();
                go(item.page);
              }}
            >
              {item.label}
            </a>
          ))}
          {githubUrl ? (
            <a className="icon-link" href={githubUrl} target="_blank" rel="noopener noreferrer" aria-label="GitHub">
              <GithubIcon />
            </a>
          ) : null}
          <a
            className="primary"
            href={hrefFor("docs")}
            onClick={(event) => {
              event.preventDefault();
              go("docs");
            }}
          >
            Get Started
          </a>
        </nav>
        <button
          type="button"
          className="menu-toggle"
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          onClick={() => setMobileOpen((open) => !open)}
        >
          <MenuIcon open={mobileOpen} />
        </button>
      </div>
      <nav className={mobileOpen ? "mobile-nav open" : "mobile-nav"} aria-label="Mobile">
        {NAV.map((item) => (
          <a
            key={item.page}
            href={hrefFor(item.page)}
            onClick={(event) => {
              event.preventDefault();
              go(item.page);
            }}
          >
            {item.label}
          </a>
        ))}
        {githubUrl ? (
          <a href={githubUrl} target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
        ) : null}
        <a
          className="primary"
          href={hrefFor("docs")}
          onClick={(event) => {
            event.preventDefault();
            go("docs");
          }}
        >
          Get Started
        </a>
      </nav>
    </header>
  );

  return (
    <div className="shell">
      {page === "home" ? (
        <>
          <div className="hero-stage">
            <BrandLineField />
            {header}
            <HomeHero go={go} githubUrl={githubUrl} />
          </div>
          <div className="lower">
            <BrandLineField opacity={0.22} />
            <div className="lower-inner">
              <HomeRest go={go} />
            </div>
          </div>
        </>
      ) : (
        <div className="page-stage">
          <BrandLineField opacity={0.18} />
          {header}
          {page === "docs" ? <Docs /> : null}
          {page === "pricing" && SHOW_PRICING_AND_TEAM ? <Pricing /> : null}
          {page === "privacy" ? <Privacy /> : null}
          {page === "security" ? <Security /> : null}
        </div>
      )}
      <footer>
        <p>© 2026 geoffsee</p>
        <div>
          <a className="credit" href="https://di-framework.dev/" target="_blank" rel="noopener noreferrer">
            Created with di-framework
          </a>
          <a
            href={hrefFor("security")}
            onClick={(event) => {
              event.preventDefault();
              go("security");
            }}
          >
            Security
          </a>
          <a
            href={hrefFor("privacy")}
            onClick={(event) => {
              event.preventDefault();
              go("privacy");
            }}
          >
            Privacy
          </a>
        </div>
      </footer>
    </div>
  );
}

function HomeHero({ go, githubUrl }: { go: (page: Page) => void; githubUrl: string | null }) {
  return (
    <main className="hero">
      <div className="hero-wordmark" aria-hidden>
        <div className="hero-inner" style={{ padding: 0 }}>
          <span className="brand-mark">am-prayer</span>
        </div>
      </div>
      <p className="hero-copy-year">© 2026 geoffsee</p>
      <div className="hero-inner">
        <div className="hero-stack">
          <div className={riseClass()} onAnimationEnd={onHeroRiseEnd}>
            <div className="release-pill">
              <span className="dot" />
              <span>v{SITE_VERSION} Released</span>
            </div>
            <h1>Continuity, undaunted.</h1>
            <p className="lede glass">
              Claude, Codex, Cursor, and the rest each keep their own history. am-prayer
              carries those local sessions and live git state forward, so the next sitting
              continues from the same thread, with the next commands already in hand.
            </p>
          </div>
          <div className={riseClass(1)} onAnimationEnd={onHeroRiseEnd}>
            <CopyCmd />
          </div>
          <div className={`actions ${riseClass(2)}`} onAnimationEnd={onHeroRiseEnd}>
            <a
              className="primary"
              href={hrefFor("docs")}
              onClick={(event) => {
                event.preventDefault();
                go("docs");
              }}
            >
              Docs
            </a>
            {githubUrl ? (
              <a className="secondary" href={githubUrl} target="_blank" rel="noopener noreferrer">
                <GithubIcon />
                GitHub
              </a>
            ) : (
              <a className="secondary" href="#demo">
                See a live thread
              </a>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

function HomeRest({ go }: { go: (page: Page) => void }) {
  return (
    <>
      <DemoPanel />

      <section className="section">
        <SectionLabel>Capabilities</SectionLabel>
        <h2>One thread across every agent.</h2>
        <p className="section-copy">
          Gather local sessions, hold them to git, and continue from the last unfinished turn.
        </p>
        <div className="feature-list">
          <article className="feature-row">
            <h2>Gather the thread</h2>
            <p>
              am-prayer reads the local session stores for 31 configured agents, including
              Claude Code, Codex, Cursor, Factory Droid, Antigravity, Grok, Junie, and Hermes,
              and places every sitting on one timeline.
            </p>
          </article>
          <article className="feature-row">
            <h2>Hold it to git</h2>
            <p>
              Agent transcripts record what was attempted. Live <code>git status</code> shows
              what is still dirty, untracked, or unpushed, so the thread matches the repo.
            </p>
          </article>
          <article className="feature-row">
            <h2>Continue from here</h2>
            <p>
              The briefing names unfinished work, dirty trees, and the next concrete command.
              Copy <code>cd</code> into the repo that continues the thread.
            </p>
          </article>
        </div>
      </section>

      <section className="section split">
        <div>
          <SectionLabel>Why this exists</SectionLabel>
          <h2>The work is one thread. The agents are many.</h2>
          <p>
            Each agent keeps its own history, in its own folder, in its own format. The
            work itself still belongs to the same projects, branches, and unfinished
            turns. am-prayer keeps that thread intact across agents and sittings, before
            the first new prompt.
          </p>
        </div>
        <ol className="steps">
          <li>
            <strong>Open the TUI.</strong> A welcome timeline appears immediately from local
            logs, then an optional model pass rewrites it in plain language.
          </li>
          <li>
            <strong>Inspect a project.</strong> Sessions from every agent that touched the
            repo sit on one timeline.
          </li>
          <li>
            <strong>Ask for the briefing.</strong> The continuity agent reads session tools and
            live git, then writes SUMMARY, PROJECT STATES, and NEXT STEPS.
          </li>
        </ol>
      </section>

      {SHOW_PRICING_AND_TEAM ? (
        <Waitlist
          discussionsUrl={githubRepoUrl() ? `${githubRepoUrl()}/discussions` : null}
          pricingHref={hrefFor("pricing")}
        />
      ) : null}
    </>
  );
}

function DemoPanel() {
  const [demo, setDemo] = useState<DemoPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(assetUrl("demo.json"))
      .then(async (response) => {
        if (!response.ok) throw new Error("Demo dataset failed to load.");
        return (await response.json()) as DemoPayload;
      })
      .then(setDemo)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  const lines = useMemo(() => demo?.timeline.split("\n") ?? [], [demo]);

  return (
    <section className="section demo" id="demo">
      <div className="demo-copy">
        <SectionLabel>Bundled continuity demo</SectionLabel>
        <h2>One thread across four repos.</h2>
        <p>These transcripts are synthetic. Your real sessions never leave the machine.</p>
      </div>
      <div className="terminal glass" aria-live="polite">
        <div className="term-chrome">
          <span className="term-dots" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          <span className="term-bar">am-prayer --timeline --demo</span>
        </div>
        <pre className="term-body">{error ? error : lines.length === 0 ? "Loading local demo…" : lines.join("\n")}</pre>
      </div>
    </section>
  );
}

function Docs() {
  return (
    <main className="prose">
      <SectionLabel>Docs</SectionLabel>
      <h1>Install am-prayer and continue the thread.</h1>
      <h2>Requirements</h2>
      <ul>
        <li>Bun 1.2 or newer</li>
        <li>Git, for live workspace inspection</li>
        <li>Optional: a local Codex, Claude, Antigravity, Grok, or Junie CLI subscription for AI briefings</li>
      </ul>
      <h2>Install from this repository</h2>
      <pre>{`bun install
bun run tui`}</pre>
      <h2>First commands</h2>
      <pre>{`am-prayer                      # TUI with the welcome timeline
am-prayer --timeline           # Instant local thread, no model call
am-prayer --demo               # Bundled synthetic continuity dataset
am-prayer --brief              # AI continuity brief via your Codex subscription
am-prayer --brief --project harbor
am-prayer --help`}</pre>
      <h2>What stays local</h2>
      <p>
        Session discovery reads files already on disk. The instant timeline never calls a
        model. An AI briefing sends project summaries and git status to the provider you
        already use, through <code>@di-framework/ai</code>. While that briefing runs, the
        TUI may fetch the prayer of the day from <code>PRAYER_API_URL</code>; that request
        does not include transcripts. am-prayer does not operate a hosted transcript store.
      </p>
      <h2>TUI keys</h2>
      <ul>
        <li><code>Enter</code> / <code>Esc</code> dismiss the welcome timeline</li>
        <li><code>t</code> reopen the timeline</li>
        <li><code>b</code> brief every project</li>
        <li><code>r</code> deep-dive the selected project</li>
        <li><code>p</code> cycle subscription CLI</li>
        <li><code>1</code>–<code>4</code> change the time window</li>
        <li><code>c</code> copy <code>cd</code> for the selected project</li>
        <li><code>q</code> quit</li>
      </ul>
    </main>
  );
}

function Privacy() {
  return (
    <main className="prose">
      <SectionLabel>Privacy</SectionLabel>
      <h1>The thread of the work stays on your machine.</h1>
      <p>
        am-prayer is a local program. It reads coding-agent session files from your home
        directory and git metadata from the repositories those sessions name. The default
        timeline is computed on the machine.
      </p>
      <h2>AI briefings</h2>
      <p>
        When you ask for an AI briefing, am-prayer uses the provider and authentication
        route you already configured, defaulting to a local Codex subscription CLI. That
        provider receives the briefing prompt, tool results, and the session excerpts the
        continuity agent requests. Review that provider’s terms the same way you do when you
        use the agent directly.
      </p>
      <h2>Prayer of the day</h2>
      <p>
        While a TUI briefing is running, am-prayer requests the prayer of the day from{" "}
        <code>PRAYER_API_URL</code>. That request does not send session transcripts, git
        metadata, or briefing text. If the prayer API is unreachable, the wait screen shows
        a spinner until the brief is ready.
      </p>
      <h2>This website</h2>
      <p>
        The demo dataset is synthetic. This marketing site is a static GitHub Pages build.
        It does not collect emails.
        {SHOW_PRICING_AND_TEAM ? TEAM_PRIVACY_NOTE : ""}
      </p>
    </main>
  );
}

function Security() {
  return (
    <main className="prose">
      <SectionLabel>Security</SectionLabel>
      <h1>Treat session logs as sensitive local data.</h1>
      <p>
        Agent transcripts can contain source code, credentials that were pasted into a
        prompt, and private repository paths. am-prayer reads those files to build a
        briefing. It does not upload the raw logs to an am-prayer service.
      </p>
      <h2>Git inspection</h2>
      <p>
        Workspace inspection runs read-only <code>git status</code> and <code>git log</code>
        in paths discovered from session metadata. It does not commit, push, or change
        remotes.
      </p>
      <h2>Reporting</h2>
      <p>
        If you find a vulnerability, open a private report with the repository maintainers
        and include the affected command, version, and a minimal reproduction. Do not attach
        real session transcripts.
      </p>
    </main>
  );
}

const root = createRoot(document.getElementById("root")!);
root.render(<App />);
