#!/usr/bin/env node

import { readFileSync, existsSync } from "fs";
import { execSync } from "child_process";

/**
 * Creates a GitHub release for the Obsidian plugin
 *
 * Usage:
 *   node release.mjs [--draft] [--prerelease]
 *
 * Options:
 *   --draft       Create a draft release (not published)
 *   --prerelease  Mark as a prerelease
 */

function main() {
  const args = process.argv.slice(2);
  const isDraft = args.includes("--draft");
  const isPrerelease = args.includes("--prerelease");

  // Read version from manifest.json
  const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
  const version = manifest.version;
  const tag = version;

  console.log(`Creating release for version ${version}...`);

  // Check if we're in a git repository
  try {
    execSync("git rev-parse --git-dir", { stdio: "ignore" });
  } catch (e) {
    console.error("Error: Not in a git repository");
    process.exit(1);
  }

  // Check for uncommitted changes
  const status = execSync("git status --porcelain", { encoding: "utf8" });
  if (status.trim()) {
    console.error("Error: You have uncommitted changes. Please commit or stash them first.");
    console.error("\nUncommitted changes:");
    console.error(status);
    process.exit(1);
  }

  // Check if tag already exists
  try {
    execSync(`git rev-parse ${tag}`, { stdio: "ignore" });
    console.error(`Error: Tag ${tag} already exists`);
    process.exit(1);
  } catch (e) {
    // Tag doesn't exist, which is what we want
  }

  // Run build
  console.log("\nBuilding plugin...");
  try {
    execSync("npm run build", { stdio: "inherit" });
  } catch (e) {
    console.error("Error: Build failed");
    process.exit(1);
  }

  // Verify build artifacts exist
  if (!existsSync("main.js")) {
    console.error("Error: main.js not found after build");
    process.exit(1);
  }

  // Create git tag
  console.log(`\nCreating git tag ${tag}...`);
  try {
    execSync(`git tag -a ${tag} -m "Release ${version}"`, { stdio: "inherit" });
  } catch (e) {
    console.error("Error: Failed to create git tag");
    process.exit(1);
  }

  // Push tag to remote
  console.log("\nPushing tag to remote...");
  try {
    execSync(`git push origin ${tag}`, { stdio: "inherit" });
  } catch (e) {
    console.error("Error: Failed to push tag to remote");
    console.error("Rolling back tag...");
    execSync(`git tag -d ${tag}`, { stdio: "ignore" });
    process.exit(1);
  }

  // Build gh release command
  let ghCommand = `gh release create ${tag} main.js manifest.json`;

  if (isDraft) {
    ghCommand += " --draft";
  }

  if (isPrerelease) {
    ghCommand += " --prerelease";
  }

  ghCommand += ` --title "v${version}" --notes "Release ${version}"`;

  // Create GitHub release
  console.log("\nCreating GitHub release...");
  try {
    execSync(ghCommand, { stdio: "inherit" });
  } catch (e) {
    console.error("Error: Failed to create GitHub release");
    console.error(
      "Note: The tag has been pushed. You may need to manually delete it or try the release again."
    );
    process.exit(1);
  }

  console.log(`\n✓ Successfully created release ${version}`);
  console.log(`\nNext steps:`);
  console.log(`1. Visit https://github.com/${getRepoInfo()}/releases to verify the release`);
  console.log(`2. Edit the release notes to add a changelog if needed`);
}

function getRepoInfo() {
  try {
    const remote = execSync("git remote get-url origin", { encoding: "utf8" }).trim();
    const match = remote.match(/github\.com[:/](.+?)(?:\.git)?$/);
    return match ? match[1] : "your-org/your-repo";
  } catch (e) {
    return "your-org/your-repo";
  }
}

main();
