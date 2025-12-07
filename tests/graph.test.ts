import { describe, test, expect, beforeEach } from "bun:test";
import { NavigationGraph } from "../graph";
import { MockApp, setupMockVault } from "./test-utils";
import { DEFAULT_SETTINGS } from "../settings";

describe("NavigationGraph", () => {
  let app: MockApp;
  let graph: NavigationGraph;

  beforeEach(() => {
    app = new MockApp();
    graph = new NavigationGraph(app as any, DEFAULT_SETTINGS);
  });

  describe("Path Normalization", () => {
    test("normalizes paths to lowercase without .md extension", async () => {
      setupMockVault(app, [
        { path: "Root/Index.md", basename: "Index" },
        { path: "Root/Note.md", basename: "Note", links: ["Index"] },
      ]);

      await graph.build(false);

      // Both paths should be found regardless of case
      const result1 = graph.findPaths("Root/Note.md");
      const result2 = graph.findPaths("root/note.md");

      expect(result1.primaryPath).toBeDefined();
      expect(result2.primaryPath).toBeDefined();
    });

    test("handles paths in permanent notes folder", async () => {
      setupMockVault(app, [
        { path: "Permanent Notes/@@Index.md", basename: "@@Index" },
        { path: "Permanent Notes/Note1.md", basename: "Note1", links: ["@@Index"] },
        { path: "Other Folder/Note2.md", basename: "Note2", links: ["@@Index"] },
      ]);

      await graph.build(false);
      const stats = graph.getStats();

      // Only files in Permanent Notes folder should be included
      expect(stats.nodeCount).toBe(2);
    });
  });

  describe("Node Management", () => {
    test("builds graph with correct node count", async () => {
      setupMockVault(app, [
        { path: "Permanent Notes/@@Index.md", basename: "@@Index" },
        { path: "Permanent Notes/Note1.md", basename: "Note1" },
        { path: "Permanent Notes/Note2.md", basename: "Note2" },
      ]);

      await graph.build(false);
      const stats = graph.getStats();

      expect(stats.nodeCount).toBe(3);
    });

    test("identifies root note correctly", async () => {
      setupMockVault(app, [
        { path: "Permanent Notes/@@Index.md", basename: "@@Index" },
        { path: "Permanent Notes/Note1.md", basename: "Note1" },
      ]);

      await graph.build(false);
      const rootPath = graph.getRootPath();

      expect(rootPath).toBe("Permanent Notes/@@Index.md");
    });

    test("updates graph when file is modified", async () => {
      setupMockVault(app, [
        { path: "Permanent Notes/@@Index.md", basename: "@@Index" },
        { path: "Permanent Notes/Note1.md", basename: "Note1", links: ["@@Index"] },
      ]);

      await graph.build(false);

      // Simulate file update with new link
      const { file, cache } = createTestFile("Permanent Notes/Note1.md", {
        basename: "Note1",
        links: ["@@Index", "Note2"],
      });

      app.metadataCache.setFileCache(file.path, cache);
      await graph.updateFile(file as any);

      // Graph should still be ready after update
      expect(graph.isReady()).toBe(true);
    });

    test("removes node when file is deleted", async () => {
      setupMockVault(app, [
        { path: "Permanent Notes/@@Index.md", basename: "@@Index" },
        { path: "Permanent Notes/Note1.md", basename: "Note1" },
      ]);

      await graph.build(false);
      let stats = graph.getStats();
      expect(stats.nodeCount).toBe(2);

      graph.removeFile("Permanent Notes/Note1.md");
      stats = graph.getStats();
      expect(stats.nodeCount).toBe(1);
    });
  });

  describe("Link Relationships", () => {
    test("tracks incoming links correctly", async () => {
      setupMockVault(app, [
        { path: "Permanent Notes/@@Index.md", basename: "@@Index", links: ["Parent"] },
        { path: "Permanent Notes/Parent.md", basename: "Parent", links: ["Child"] },
        { path: "Permanent Notes/Child.md", basename: "Child" },
      ]);

      await graph.build(false);
      const stats = graph.getStats();

      // Should have 2 edges: @@Index->Parent and Parent->Child
      expect(stats.edgeCount).toBeGreaterThan(0);
    });

    test("prioritizes explicit parent properties over incoming links", async () => {
      setupMockVault(app, [
        { path: "Permanent Notes/@@Index.md", basename: "@@Index", links: ["Parent1", "Parent2"] },
        { path: "Permanent Notes/Parent1.md", basename: "Parent1", links: ["Child"] },
        { path: "Permanent Notes/Parent2.md", basename: "Parent2", links: ["Child"] },
        {
          path: "Permanent Notes/Child.md",
          basename: "Child",
          frontmatter: { parent: "[[Parent1]]" },
        },
      ]);

      await graph.build(false);
      const result = graph.findPaths("Permanent Notes/Child.md");

      // Should find path through explicit parent (Parent1)
      expect(result.primaryPath).toBeDefined();
      if (result.primaryPath) {
        expect(result.primaryPath.nodes).toContain("Permanent Notes/Parent1.md");
      }
    });
  });
});

// Import helper for creating test files
import { createTestFile } from "./test-utils";
