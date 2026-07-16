import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

function sizeOf(buffer: Buffer): { width: number; height: number; alpha?: boolean } {
  if (buffer.subarray(1, 4).toString() === "PNG") {
    return {
      width: buffer.readUInt32BE(16),
      height: buffer.readUInt32BE(20),
      alpha: [4, 6].includes(buffer[25]) || buffer.includes(Buffer.from("tRNS"))
    };
  }

  const chunk = buffer.subarray(12, 16).toString();
  if (chunk === "VP8X") {
    return {
      width: buffer.readUIntLE(24, 3) + 1,
      height: buffer.readUIntLE(27, 3) + 1
    };
  }
  if (chunk === "VP8 ") {
    return {
      width: buffer.readUInt16LE(26) & 0x3fff,
      height: buffer.readUInt16LE(28) & 0x3fff
    };
  }
  if (chunk === "VP8L") {
    const bits = buffer.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  throw new Error(`Unsupported image format: ${chunk}`);
}

describe("asset contract", () => {
  it("ships every manifested image at its declared dimensions", async () => {
    const manifest = JSON.parse(
      await readFile("public/assets/assets-manifest.json", "utf8")
    ) as {
      assets: Record<string, { path: string; width: number; height: number; anchor: unknown }>;
    };

    for (const asset of Object.values(manifest.assets)) {
      const buffer = await readFile(path.join("public/assets", asset.path));
      expect(sizeOf(buffer)).toMatchObject({ width: asset.width, height: asset.height });
      expect(asset.anchor).toBeTruthy();
      if (asset.path.endsWith(".png")) expect(sizeOf(buffer).alpha).toBe(true);
    }
  });

  it("ships both provenance-tracked pre-generated Omni clips", async () => {
    const manifest = JSON.parse(
      await readFile("public/assets/reconstruction/manifest.json", "utf8")
    ) as Record<"take1" | "take2", {
      source: string;
      model: string;
      inputHash: string;
      generatedAt: string;
      path: string;
    }>;

    for (const take of ["take1", "take2"] as const) {
      const entry = manifest[take];
      expect(entry).toMatchObject({ source: "OMNI", model: "gemini-omni-flash-preview" });
      expect(entry.inputHash).toMatch(/^[a-f0-9]{64}$/);
      expect(Number.isNaN(Date.parse(entry.generatedAt))).toBe(false);
      expect(entry.path).toMatch(/^\/assets\/reconstruction\/take-[12]-omni\.mp4$/);
      const video = await readFile(path.join("public", entry.path));
      expect(video.length).toBeGreaterThan(1_000);
      expect(video.subarray(4, 8).toString()).toBe("ftyp");
    }
  });
});
