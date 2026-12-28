import { chmod, mkdir } from "node:fs/promises";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const outfile = join(root, "bin", "am-prayer.js");

await mkdir(join(root, "bin"), { recursive: true });

const result = await Bun.build({
  entrypoints: [join(root, "src", "tui", "index.tsx")],
  target: "bun",
  packages: "external",
  minify: true,
});

if (!result.success || result.outputs.length !== 1) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

const output = result.outputs[0]!;
await Bun.write(outfile, output);
await chmod(outfile, 0o755);
console.log(`Wrote ${outfile}`);
