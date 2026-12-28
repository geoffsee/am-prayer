import React, { useEffect, useMemo, useState } from "react";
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
  return repo ? `https://github.com/${repo}` : null;
}

function App() {
  const [page, setPage] = useState<Page>(() => pageFromPath(window.location.pathname));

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
    window.scrollTo(0, 0);
  };

  return (
    <div className="shell">
      <header className="top">
        <a
          className="brand"
          href={hrefFor("home")}
          onClick={(event) => {
            event.preventDefault();
            go("home");
          }}
        >
          <span className="mark">AM</span>
          <span>Prayer</span>
        </a>
        <nav>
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
        </nav>
        <a
          className="ghost"
          href={hrefFor("docs")}
          onClick={(event) => {
            event.preventDefault();
            go("docs");
          }}
        >
          Install
        </a>
      </header>
      {page === "home" ? <Home go={go} /> : null}
      {page === "docs" ? <Docs /> : null}
      {page === "pricing" && SHOW_PRICING_AND_TEAM ? <Pricing /> : null}
      {page === "privacy" ? <Privacy /> : null}
      {page === "security" ? <Security /> : null}
      <footer>
        <p>AM Prayer is open source. Session transcripts stay on your machine.</p>
        <div>
          <a
            className="credit"
            href="https://di-framework.dev/"
            target="_blank"
            rel="noopener noreferrer"
          >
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

function Home({ go }: { go: (page: Page) => void }) {
  return (
    <main>
      <section className="hero">
        <p className="eyebrow">Local-first continuity for multi-agent work</p>
        <h1 className="hero-title">
          Continuity, <em>undaunted</em>.
        </h1>
        <p className="lede">
          Claude, Codex, Cursor, and the rest each keep their own history. AM Prayer
          carries those local sessions and live git state forward, so the next sitting
          continues from the same thread, with the next commands already in hand.
        </p>
        <div className="actions">
          <a
            className="primary"
            href={hrefFor("docs")}
            onClick={(event) => {
              event.preventDefault();
              go("docs");
            }}
          >
            Install the CLI
          </a>
          <a className="secondary" href="#demo">
            See a live thread
          </a>
        </div>
        <p className="fine">
          Uses the coding-agent subscription you already pay for. No AM Prayer cloud account.
        </p>
      </section>

      <DemoPanel />

      <section className="grid three">
        <article>
          <h2>Gather the thread</h2>
          <p>
            AM Prayer reads the local session stores for 31 configured agents, including
            Claude Code, Codex, Cursor, Factory Droid, Antigravity, Grok, Junie, and Hermes,
            and places every sitting on one timeline.
          </p>
        </article>
        <article>
          <h2>Hold it to git</h2>
          <p>
            Agent transcripts record what was attempted. Live <code>git status</code> shows
            what is still dirty, untracked, or unpushed, so the thread matches the repo.
          </p>
        </article>
        <article>
          <h2>Continue from here</h2>
          <p>
            The briefing names unfinished work, dirty trees, and the next concrete command.
            Copy <code>cd</code> into the repo that continues the thread.
          </p>
        </article>
      </section>

      <section className="split">
        <div>
          <p className="eyebrow">Why this exists</p>
          <h2>The work is one thread. The agents are many.</h2>
          <p>
            Each agent keeps its own history, in its own folder, in its own format. The
            work itself still belongs to the same projects, branches, and unfinished
            turns. AM Prayer keeps that thread intact across agents and sittings, before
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
    </main>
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
    <section className="demo" id="demo">
      <div className="demo-copy">
        <p className="eyebrow">Bundled continuity demo</p>
        <h2>One thread across four repos.</h2>
        <p>
          These transcripts are synthetic. Your real sessions never leave the machine.
        </p>
      </div>
      <pre className="terminal" aria-live="polite">
        <span className="term-bar">am-prayer --timeline --demo</span>
        {error ? error : lines.length === 0 ? "Loading local demo…" : lines.join("\n")}
      </pre>
    </section>
  );
}

function Docs() {
  return (
    <main className="prose">
      <p className="eyebrow">Docs</p>
      <h1>Install AM Prayer and continue the thread.</h1>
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
        does not include transcripts. AM Prayer does not operate a hosted transcript store.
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
      <p className="eyebrow">Privacy</p>
      <h1>The thread of the work stays on your machine.</h1>
      <p>
        AM Prayer is a local program. It reads coding-agent session files from your home
        directory and git metadata from the repositories those sessions name. The default
        timeline is computed on the machine.
      </p>
      <h2>AI briefings</h2>
      <p>
        When you ask for an AI briefing, AM Prayer uses the provider and authentication
        route you already configured, defaulting to a local Codex subscription CLI. That
        provider receives the briefing prompt, tool results, and the session excerpts the
        continuity agent requests. Review that provider’s terms the same way you do when you
        use the agent directly.
      </p>
      <h2>Prayer of the day</h2>
      <p>
        While a TUI briefing is running, AM Prayer requests the prayer of the day from{" "}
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
      <p className="eyebrow">Security</p>
      <h1>Treat session logs as sensitive local data.</h1>
      <p>
        Agent transcripts can contain source code, credentials that were pasted into a
        prompt, and private repository paths. AM Prayer reads those files to build a
        briefing. It does not upload the raw logs to an AM Prayer service.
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
