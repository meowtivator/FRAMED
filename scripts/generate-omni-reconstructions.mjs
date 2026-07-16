import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

const root = fileURLToPath(new URL("../", import.meta.url));
const outputDir = fileURLToPath(new URL("../public/assets/reconstruction/", import.meta.url));
const manifestPath = `${outputDir}manifest.json`;
const apiKey = process.env.GEMINI_API_KEY?.trim();
const model = process.env.OMNI_MODEL?.trim() || "gemini-omni-flash-preview";
const configuredTimeout = Number(process.env.OMNI_TIMEOUT_MS);
const timeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout > 0
  ? configuredTimeout
  : 30_000;

async function main() {
  if (!apiKey) throw new Error("GEMINI_API_KEY is required for manual Omni generation.");

const projects = [
  {
    key: "take1",
    inputPath: `${root}public/assets/lab/lab-antidote-taken.webp`,
    outputName: "take-1-omni.mp4",
    prompt: [
      "Create a short silent 16:9 surveillance reconstruction of a fictional nonviolent safety-training simulation.",
      "Show three calm visual beats: a character walks past a seated coworker, collects a blue medical canister, then exits.",
      "Use selective tight surveillance crops while preserving room geometry and calm behavior.",
      "No distress, violence, danger, emergency content, captions, logos, UI, subtitles, or readable text."
    ].join(" ")
  },
  {
    key: "take2",
    inputPath: `${root}public/assets/lab/lab-retake.webp`,
    outputName: "take-2-omni.mp4",
    prompt: [
      "Create a short silent 16:9 surveillance reconstruction of a fictional nonviolent safety-training simulation.",
      "Show three calm visual beats: a character activates a control switch while a stable status display remains visible, collects a blue canister, then exits.",
      "Use wide contextual surveillance framing and preserve the visible control-and-status relationship and room geometry.",
      "No distress, violence, danger, emergency content, captions, logos, UI, subtitles, or readable text."
    ].join(" ")
  }
];

const client = new GoogleGenAI({ apiKey });
const generated = [];
for (const project of projects) {
  const image = await readFile(project.inputPath);
  const interaction = await client.interactions.create(
    {
      model,
      stream: false,
      input: [
        { type: "image", data: image.toString("base64"), mime_type: "image/webp" },
        { type: "text", text: project.prompt }
      ],
      response_modalities: ["video"],
      response_format: { type: "video", aspect_ratio: "16:9" },
      generation_config: { video_config: { task: "image_to_video" } }
    },
    { timeout: timeoutMs }
  );
  const video = readVideo(interaction);
  generated.push({
    ...project,
    bytes: video,
    inputHash: createHash("sha256")
      .update(model)
      .update("\0")
      .update(project.prompt)
      .update("\0")
      .update(image)
      .digest("hex")
  });
}

await mkdir(outputDir, { recursive: true });
const temporaryPaths = [];
try {
  for (const item of generated) {
    const temporaryPath = `${outputDir}.${item.outputName}.${process.pid}.${randomUUID()}.tmp`;
    temporaryPaths.push(temporaryPath);
    await writeFile(temporaryPath, item.bytes, { flag: "wx" });
  }

  const generatedAt = new Date().toISOString();
  const manifest = Object.fromEntries(
    generated.map((item) => [
      item.key,
      {
        source: "OMNI",
        model,
        inputHash: item.inputHash,
        generatedAt,
        path: `/assets/reconstruction/${item.outputName}`
      }
    ])
  );
  const manifestTemporaryPath = `${outputDir}.manifest.${process.pid}.${randomUUID()}.tmp`;
  temporaryPaths.push(manifestTemporaryPath);
  await writeFile(manifestTemporaryPath, `${JSON.stringify(manifest, null, 2)}\n`, {
    flag: "wx"
  });

  for (let index = 0; index < generated.length; index += 1) {
    await rename(temporaryPaths[index], `${outputDir}${generated[index].outputName}`);
  }
  await rename(manifestTemporaryPath, manifestPath);
  console.info("Generated Take 1 and Take 2 Omni reconstructions and updated the manifest.");
} finally {
  await Promise.all(
    temporaryPaths.map((temporaryPath) => unlink(temporaryPath).catch(() => undefined))
  );
}
}

void main().catch((error) => {
  const name = error instanceof Error ? error.name : "UnknownError";
  const status = readStatus(error);
  const message = sanitizeMessage(error instanceof Error ? error.message : "Generation failed");
  console.error(`[omni-generation] ${name}${status ? ` (${status})` : ""}: ${message}`);
  process.exitCode = 1;
});

function readStatus(error) {
  if (!error || typeof error !== "object") return undefined;
  const value = "status" in error ? error.status : "code" in error ? error.code : undefined;
  return typeof value === "number" || (typeof value === "string" && /^\d{3}$/.test(value))
    ? String(value)
    : undefined;
}

function sanitizeMessage(message) {
  const firstLine = message.split(/\r?\n/, 1)[0]
    .replace(/AIza[A-Za-z0-9_-]+/g, "[redacted]")
    .replace(/[A-Za-z0-9+/=]{64,}/g, "[redacted]")
    .replace(/\s+/g, " ")
    .trim();
  return (firstLine || "Generation failed").slice(0, 240);
}

function readVideo(value) {
  const output = value && typeof value === "object" ? value.output_video : undefined;
  const data = output && typeof output === "object" ? output.data : undefined;
  const mimeType = output && typeof output === "object" ? output.mime_type : undefined;
  if (
    mimeType !== "video/mp4" ||
    typeof data !== "string" ||
    data.length === 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(data)
  ) {
    throw new Error("Omni did not return a valid MP4 payload.");
  }
  const bytes = Buffer.from(data, "base64");
  if (bytes.length === 0) throw new Error("Omni returned an empty MP4 payload.");
  return bytes;
}
