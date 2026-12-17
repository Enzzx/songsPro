#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");

const RUNTIME_DIRS = ["shared", "background", "content", "popup", "options", "icons"];
const TARGETS = [
  { name: "firefox", manifest: "manifest.firefox.json" },
  { name: "chrome", manifest: "manifest.chrome.json" }
];

function copyDirSync(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirSync(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function buildTarget({ name, manifest }) {
  const outDir = path.join(DIST, name);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  for (const dir of RUNTIME_DIRS) {
    const srcDir = path.join(ROOT, dir);
    if (fs.existsSync(srcDir)) {
      copyDirSync(srcDir, path.join(outDir, dir));
    }
  }

  const manifestSrc = path.join(ROOT, manifest);
  const manifestDest = path.join(outDir, "manifest.json");
  fs.copyFileSync(manifestSrc, manifestDest);
  console.log(`Built ${name} -> ${path.relative(ROOT, outDir)}/`);
}

fs.mkdirSync(DIST, { recursive: true });
for (const target of TARGETS) {
  buildTarget(target);
}
