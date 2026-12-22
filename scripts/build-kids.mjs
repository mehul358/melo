import { copyFileSync, lstatSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const source = join(root, "sites/kids");
const output = join(root, "dist/kids");
const files = readFileSync(join(import.meta.dirname, "kids-public-files.txt"), "utf8").trim().split(/\r?\n/);

// Validate the full list before replacing the previous build. Never follow links
// through a parent directory or expand a directory into unreviewed content.
for (const file of files) {
  let path = root;
  for (const part of ["sites", "kids", ...file.split("/")]) {
    if (file !== "_headers" && !/^[a-z0-9][a-z0-9._-]*$/i.test(part)) {
      throw new Error("Invalid Kids public path");
    }
    path = join(path, part);
    if (lstatSync(path).isSymbolicLink()) throw new Error(`Unexpected link: ${file}`);
  }
  if (!lstatSync(path).isFile()) throw new Error(`Expected file: ${file}`);
}

const dist = dirname(output);
if (lstatSync(dist, { throwIfNoEntry: false })?.isSymbolicLink()) {
  throw new Error("Refusing to publish through a linked dist directory");
}
rmSync(output, { recursive: true, force: true });
for (const file of files) {
  const target = join(output, file);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(join(source, file), target);
}
console.log(`Copied ${files.length} public files to dist/kids.`);
