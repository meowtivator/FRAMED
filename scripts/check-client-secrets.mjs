import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const forbidden = ["GEMINI_API_KEY", "VITE_GEMINI", "AIza"];
const extensions = new Set([".html", ".js", ".css", ".map"]);

async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const target = path.join(directory, entry.name);
      return entry.isDirectory()
        ? files(target)
        : extensions.has(path.extname(entry.name))
          ? [target]
          : [];
    })
  );
  return nested.flat();
}

const matches = [];
for (const file of await files("dist")) {
  const contents = await readFile(file, "utf8");
  for (const token of forbidden) if (contents.includes(token)) matches.push(`${file}: ${token}`);
}

if (matches.length) {
  console.error(`Client secret boundary failed:\n${matches.join("\n")}`);
  process.exit(1);
}

console.log("Client secret boundary: clean");
