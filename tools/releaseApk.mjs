// npm run release: publishes the APK Unity just built as a new GitHub Release, so the landing page's Download
// button and QR code (they link to .../releases/latest/download/GlowUp.apk) serve the new version at once.
// A git push does NOT do this: APK files are gitignored and never go to GitHub with the code.
//
// Routine: raise the version in Unity (Project Settings > Player > Version) > GlowUp > Build Android APK > npm run release
// Options: --notes "what changed"   --dry-run (checks everything, publishes nothing)
// Needs: the GitHub CLI (gh), signed in with an account that can push to the repository. Free.

import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = "EqoSystem/GlowUp";
const ASSET = "GlowUp.apk";                                  // fixed name: the "latest" link depends on it
const LINK = `https://github.com/${REPO}/releases/latest/download/${ASSET}`;
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const builds = join(root, "GlowUp", "Builds");

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const notesAt = args.indexOf("--notes");
const extraNotes = notesAt >= 0 ? String(args[notesAt + 1] || "") : "";

function stop(message) { console.error("\n  Not released: " + message + "\n"); process.exit(1); }
function gh(...ghArgs) { return spawnSync("gh", ghArgs, { encoding: "utf8" }); }   // arguments as a list, never through a shell

// 1. the newest normal release APK (not the development or panelist builds) straight in GlowUp/Builds
let apks = [];
try {
    apks = readdirSync(builds).filter((name) => /^GlowUp(\.\d+)?\.apk$/i.test(name))
        .map((name) => ({ name, path: join(builds, name), time: statSync(join(builds, name)).mtimeMs }))
        .sort((a, b) => b.time - a.time);
} catch (error) { /* no Builds folder yet */ }
if (apks.length === 0) stop("no APK in GlowUp/Builds. Build it first in Unity: GlowUp > Build Android APK.");
const apk = apks[0];

// 2. the version Unity stamps into the app (Player Settings > Version)
const settings = readFileSync(join(root, "GlowUp", "ProjectSettings", "ProjectSettings.asset"), "utf8");
const version = (settings.match(/^\s*bundleVersion:\s*(\S+)/m) || [])[1];
if (!version) stop("could not read the app version (bundleVersion) from ProjectSettings.asset.");
const tag = "v" + version;

// 3. gh is there and signed in; the version is new; the APK is newer than the last release
if (gh("--version").status !== 0) stop("the GitHub CLI (gh) is not installed. Get it free from https://cli.github.com, then run: gh auth login");
if (gh("auth", "status").status !== 0) stop("gh is not signed in. Run: gh auth login");
if (gh("release", "view", tag, "-R", REPO).status === 0) stop(`a release ${tag} already exists. Raise the version in Unity (Project Settings > Player > Version), build again, then run this.`);
const latest = gh("release", "view", "-R", REPO, "--json", "createdAt,tagName");
if (latest.status === 0) {
    const last = JSON.parse(latest.stdout);
    if (apk.time < Date.parse(last.createdAt)) stop(`${apk.name} is older than the last release (${last.tagName}). Build it again in Unity first.`);
}

const mb = (statSync(apk.path).size / 1048576).toFixed(1);
console.log(`\n  APK:     ${apk.name} (${mb} MB, built ${new Date(apk.time).toLocaleString()})`);
console.log(`  Release: ${tag} on ${REPO}, file ${ASSET}`);
if (dryRun) { console.log("\n  Dry run: everything checks out, nothing was published.\n"); process.exit(0); }

// 4. publish under the fixed file name
const folder = join(tmpdir(), "glowup-release");
mkdirSync(folder, { recursive: true });
const upload = join(folder, ASSET);
copyFileSync(apk.path, upload);
const notes = [
    extraNotes,
    "**Install on Android:** download GlowUp.apk on the phone, open it, allow installing from this source once, then tap Install.",
    "Updating: install the new file over the old app. Your account and scans stay."
].filter(Boolean).join("\n\n");
const made = gh("release", "create", tag, upload, "-R", REPO, "--latest", "--title", `GlowUp ${version}`, "--notes", notes);
if (made.status !== 0) stop("gh could not create the release:\n" + (made.stderr || made.stdout));
console.log("  Published: " + made.stdout.trim());

// 5. the link the website and QR code use now answers with the new file
try {
    const answer = await fetch(LINK, { method: "HEAD", redirect: "manual" });
    console.log(answer.status === 302 ? `  Download link works: ${LINK}\n` : `  Check the link by hand (answered ${answer.status}): ${LINK}\n`);
} catch (error) { console.log(`  Could not check the link (${error.message}). Open it by hand: ${LINK}\n`); }
