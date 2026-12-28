import React from "react";

export const TEAM_PRIVACY_NOTE =
  " Team interest goes through GitHub Discussions on the public repository.";

export function Waitlist({
  discussionsUrl,
  pricingHref,
}: {
  discussionsUrl: string | null;
  pricingHref: string;
}) {
  return (
    <section className="waitlist">
      <div>
        <p className="section-label"><span className="rule" /><span>Team edition</span></p>
        <h2>Keep the CLI free. Tell us if a shared thread would help a team.</h2>
        <p>
          The open-source CLI is the product. A later team edition would add shared
          continuity notes for a repo, still with transcripts remaining local unless you
          choose to share a brief.
        </p>
      </div>
      <div className="waitlist-card glass">
        {discussionsUrl ? (
          <>
            <p>
              Ask for a shared thread on GitHub Discussions. The CLI stays free, and
              transcripts stay on each machine unless a brief is shared.
            </p>
            <a
              className="primary"
              href={discussionsUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open a team discussion
            </a>
          </>
        ) : (
          <>
            <p>
              The CLI stays free. Team pricing and the shared-thread option are on the
              Pricing page.
            </p>
            <a className="primary" href={pricingHref}>
              See pricing
            </a>
          </>
        )}
      </div>
    </section>
  );
}

export function Pricing() {
  return (
    <main>
      <section className="hero compact">
        <p className="section-label"><span className="rule" /><span>Pricing</span></p>
        <h1>Continuity stays free.</h1>
        <p className="lede">
          am-prayer is open source. You already pay the agent vendors. The thread of the
          work stays on your machine, with no second meter on top.
        </p>
      </section>
      <section className="grid two">
        <article className="price glass">
          <h2>Open Source</h2>
          <p className="amount">$0</p>
          <ul>
            <li>CLI and TUI</li>
            <li>Local session scan across configured agents</li>
            <li>Instant timeline with no model call</li>
            <li>AI briefing through your existing subscription CLI</li>
            <li>MIT license</li>
          </ul>
        </article>
        <article className="price featured glass">
          <h2>Team</h2>
          <p className="amount">Waitlist</p>
          <ul>
            <li>Shared continuity notes for a repo</li>
            <li>Optional brief export for standup</li>
            <li>Admin controls for which agents a team scans</li>
            <li>Transcripts remain local unless a brief is shared</li>
          </ul>
        </article>
      </section>
    </main>
  );
}
