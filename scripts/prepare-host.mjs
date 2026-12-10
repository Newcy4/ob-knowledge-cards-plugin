import { copyFile, mkdir, writeFile, access } from "node:fs/promises";
import { resolve } from "node:path";

const vault = resolve(".test-vault");
const directory = `${vault}/.obsidian/plugins/knowledge-cards`;
await mkdir(directory, { recursive: true });
for (const file of ["main.js", "manifest.json", "styles.css"])
  await copyFile(file, `${directory}/${file}`);
try {
  await access(`${vault}/.obsidian/community-plugins.json`);
} catch {
  await writeFile(
    `${vault}/.obsidian/community-plugins.json`,
    '["knowledge-cards"]',
  );
}
await mkdir("/tmp/knowledgecards-obsidian-profile", { recursive: true });
await writeFile(
  "/tmp/knowledgecards-obsidian-profile/obsidian.json",
  JSON.stringify({
    vaults: {
      "knowledgecards-test": { path: vault, ts: Date.now(), open: true },
    },
  }),
);
console.log(`Isolated test vault: ${vault}`);
console.log(
  "Launch Obsidian with --user-data-dir=/tmp/knowledgecards-obsidian-profile --remote-debugging-port=9227",
);
