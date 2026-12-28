import { cp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const siteDir = join(root, "site");
const outDir = join(root, "dist", "pages");

function githubRepositoryFromRemote(remote: string): string {
  const trimmed = remote.trim().replace(/\.git$/, "");
  const match = trimmed.match(/github\.com[:/]([^/]+\/[^/]+)$/);
  return match?.[1] ?? "";
}

async function resolveGithubRepository(): Promise<string> {
  const fromEnv = (process.env.BUN_PUBLIC_GITHUB_REPOSITORY ?? process.env.GITHUB_REPOSITORY ?? "").trim();
  if (fromEnv) return fromEnv;
  try {
    const remote = (await Bun.$`git remote get-url origin`.cwd(root).text()).trim();
    return githubRepositoryFromRemote(remote);
  } catch {
    return "";
  }
}

const githubRepository = await resolveGithubRepository();
const showPricingAndTeam = (process.env.BUN_PUBLIC_SHOW_PRICING_AND_TEAM ?? "").trim();
const pricingAndTeamEnabled = ["1", "true", "yes"].includes(showPricingAndTeam.toLowerCase());
const pricingTeamModule = join(
  siteDir,
  pricingAndTeamEnabled ? "pricing-team.tsx" : "pricing-team-off.tsx",
);

await Bun.$`bun ${join(root, "scripts", "build-demo.ts")}`;

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

const build = await Bun.build({
  entrypoints: [join(siteDir, "index.html")],
  outdir: outDir,
  minify: true,
  publicPath: "./",
  target: "browser",
  define: {
    "process.env.BUN_PUBLIC_GITHUB_REPOSITORY": JSON.stringify(githubRepository),
    "process.env.BUN_PUBLIC_SHOW_PRICING_AND_TEAM": JSON.stringify(showPricingAndTeam),
  },
  plugins: [
    {
      name: "gate-pricing-and-team",
      setup(build) {
        build.onResolve({ filter: /^\.\/pricing-team$/ }, () => ({ path: pricingTeamModule }));
      },
    },
  ],
});

if (!build.success) {
  for (const log of build.logs) console.error(log);
  process.exit(1);
}

await cp(join(siteDir, "demo.json"), join(outDir, "demo.json"));
await Bun.write(join(outDir, ".nojekyll"), "");
await cp(join(outDir, "index.html"), join(outDir, "404.html"));

console.log(`Built GitHub Pages site in ${outDir}`);
console.log(
  pricingAndTeamEnabled
    ? "Pricing and team edition are visible."
    : "Pricing and team edition are hidden. Set BUN_PUBLIC_SHOW_PRICING_AND_TEAM=true to show them.",
);
