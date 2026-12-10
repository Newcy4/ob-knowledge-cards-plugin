import { copyFile, mkdir } from "node:fs/promises";

const destination = new URL("../dist/knowledge-cards/", import.meta.url);
await mkdir(destination, { recursive: true });
for (const filename of ["main.js", "manifest.json", "styles.css"]) {
  await copyFile(
    new URL(`../${filename}`, import.meta.url),
    new URL(filename, destination),
  );
}
console.log(`Plugin files: ${destination.pathname}`);
