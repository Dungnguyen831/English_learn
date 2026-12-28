import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const rootDir = resolve(process.cwd());
const webDir = join(rootDir, "apps", "web");
const standaloneDir = join(webDir, ".next", "standalone");
const standaloneWebDir = join(standaloneDir, "apps", "web");

if (!existsSync(join(standaloneWebDir, "server.js"))) {
  throw new Error(
    "Missing apps/web/.next/standalone/apps/web/server.js. Run `pnpm build` first."
  );
}

// Copy static assets and public directory into standalone bundle
const staticSrc = join(webDir, ".next", "static");
const staticDst = join(standaloneWebDir, ".next", "static");
if (existsSync(staticSrc)) {
  mkdirSync(staticDst, { recursive: true });
  cpSync(staticSrc, staticDst, { recursive: true, force: true });
}

const publicSrc = join(webDir, "public");
const publicDst = join(standaloneWebDir, "public");
if (existsSync(publicSrc)) {
  mkdirSync(publicDst, { recursive: true });
  cpSync(publicSrc, publicDst, { recursive: true, force: true });
}

// Write Cloud Run entrypoint server.js that honors PORT and binds 0.0.0.0 on Cloud Run
const serverEntry = `process.env.HOSTNAME = process.env.K_SERVICE ? "0.0.0.0" : "127.0.0.1";
process.env.PORT = process.env.PORT || "8080";
require("./apps/web/server.js");
`;
writeFileSync(join(standaloneDir, "server.js"), serverEntry, "utf-8");

// Write clean package.json for nodejs22 Cloud Run base image (npm start -> node server.js)
const standalonePkg = {
  name: "echoflow-web",
  version: "0.1.0",
  private: true,
  scripts: {
    start: "node server.js",
  },
};
writeFileSync(
  join(standaloneDir, "package.json"),
  JSON.stringify(standalonePkg, null, 2) + "\n",
  "utf-8"
);

// Write .gcloudignore inside standalone directory keeping node_modules/ and .next/ unignored
const gcloudIgnore = `.git/
.env*
.venv/
venv/
__pycache__/
*.pyc
.next/cache/
node_modules/.cache/
.cache/
.turbo/
coverage/
*.map
*.d.ts
*.tsbuildinfo
`;
writeFileSync(join(standaloneDir, ".gcloudignore"), gcloudIgnore, "utf-8");

console.log("Prepared standalone Cloud Run bundle at apps/web/.next/standalone");
