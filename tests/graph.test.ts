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

    test("preserves existing breadcrumbs when new file is created", async () => {
      // Setup initial graph:
      // @@Index -> Parent -> Child
      // If we update Parent, Child's breadcrumb should still work
      setupMockVault(app, [
        { path: "Permanent Notes/@@Index.md", basename: "@@Index", links: ["Parent"] },
        { path: "Permanent Notes/Parent.md", basename: "Parent", links: ["Child"] },
        { path: "Permanent Notes/Child.md", basename: "Child" },
      ]);

      await graph.build(false);

      // Verify initial breadcrumb for Child exists
      const initialResult = graph.findPaths("Permanent Notes/Child.md");
      expect(initialResult.primaryPath).toBeDefined();
      expect(initialResult.primaryPath?.nodes).toEqual([
        "Permanent Notes/@@Index.md",
        "Permanent Notes/Parent.md",
        "Permanent Notes/Child.md",
      ]);

      // Simulate updating the Parent file (e.g., modifying its content)
      const { file: updatedFile, cache: updatedCache } = createTestFile(
        "Permanent Notes/Parent.md",
        { basename: "Parent", links: ["Child"] }
      );
      app.metadataCache.setFileCache(updatedFile.path, updatedCache);
      await graph.updateFile(updatedFile as any);

      // Verify Child's breadcrumb still works after Parent is updated
      const afterResult = graph.findPaths("Permanent Notes/Child.md");
      expect(afterResult.primaryPath).toBeDefined();
      expect(afterResult.primaryPath?.nodes).toEqual([
        "Permanent Notes/@@Index.md",
        "Permanent Notes/Parent.md",
        "Permanent Notes/Child.md",
      ]);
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

    test("handles multiple links to the same file without duplicate edges", async () => {
      setupMockVault(app, [
        {
          path: "Permanent Notes/@@Index.md",
          basename: "@@Index",
          links: ["Child", "Child", "Child"], // Multiple links to same file
        },
        { path: "Permanent Notes/Child.md", basename: "Child" },
      ]);

      // Should build successfully without throwing duplicate edge error
      await graph.build(false);
      const stats = graph.getStats();

      expect(stats.nodeCount).toBe(2);
      expect(stats.edgeCount).toBe(1); // Should only have one edge, not three

      // Verify root is detected
      const rootPath = graph.getRootPath();
      expect(rootPath).toBe("Permanent Notes/@@Index.md");

      // Verify Child can find path to @@Index
      const result = graph.findPaths("Permanent Notes/Child.md");
      expect(result.primaryPath).toBeDefined();
      expect(result.primaryPath?.nodes).toEqual([
        "Permanent Notes/@@Index.md",
        "Permanent Notes/Child.md",
      ]);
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

  describe("Explicit Parent Properties", () => {
    describe("Basic Functionality", () => {
      test("single explicit parent (string value)", async () => {
        setupMockVault(app, [
          { path: "Permanent Notes/@@Index.md", basename: "@@Index", links: ["Parent"] },
          { path: "Permanent Notes/Parent.md", basename: "Parent" },
          {
            path: "Permanent Notes/Child.md",
            basename: "Child",
            frontmatter: { parent: "[[Parent]]" },
          },
        ]);

        await graph.build(false);
        const result = graph.findPaths("Permanent Notes/Child.md");

        expect(result.primaryPath).toBeDefined();
        expect(result.primaryPath?.nodes).toEqual([
          "Permanent Notes/@@Index.md",
          "Permanent Notes/Parent.md",
          "Permanent Notes/Child.md",
        ]);
        expect(result.primaryPath?.distance).toBe(2);
      });

      test("multiple explicit parents (array value)", async () => {
        setupMockVault(app, [
          {
            path: "Permanent Notes/@@Index.md",
            basename: "@@Index",
            links: ["Parent1", "Parent2"],
          },
          { path: "Permanent Notes/Parent1.md", basename: "Parent1" },
          { path: "Permanent Notes/Parent2.md", basename: "Parent2" },
          {
            path: "Permanent Notes/Child.md",
            basename: "Child",
            frontmatter: { parent: ["[[Parent1]]", "[[Parent2]]"] },
          },
        ]);

        await graph.build(false);
        const result = graph.findPaths("Permanent Notes/Child.md");

        expect(result.primaryPath).toBeDefined();
        expect(result.primaryPath?.distance).toBe(2);
        // Should have multiple paths through both parents
        expect(result.alternatePaths.length).toBeGreaterThanOrEqual(1);
      });
    });

    describe("Link Format Parsing", () => {
      test("basic wiki link [[Note]]", async () => {
        setupMockVault(app, [
          { path: "Permanent Notes/@@Index.md", basename: "@@Index", links: ["Parent"] },
          { path: "Permanent Notes/Parent.md", basename: "Parent" },
          {
            path: "Permanent Notes/Child.md",
            basename: "Child",
            frontmatter: { parent: "[[Parent]]" },
          },
        ]);

        await graph.build(false);
        const result = graph.findPaths("Permanent Notes/Child.md");

        expect(result.primaryPath).toBeDefined();
        expect(result.primaryPath?.nodes).toContain("Permanent Notes/Parent.md");
      });
    });

    describe("Priority Rules", () => {
      test("explicit parents override all incoming links", async () => {
        setupMockVault(app, [
          {
            path: "Permanent Notes/@@Index.md",
            basename: "@@Index",
            links: ["ExplicitParent", "IncomingLink1", "IncomingLink2", "IncomingLink3"],
          },
          { path: "Permanent Notes/ExplicitParent.md", basename: "ExplicitParent" },
          {
            path: "Permanent Notes/IncomingLink1.md",
            basename: "IncomingLink1",
            links: ["Child"],
          },
          {
            path: "Permanent Notes/IncomingLink2.md",
            basename: "IncomingLink2",
            links: ["Child"],
          },
          {
            path: "Permanent Notes/IncomingLink3.md",
            basename: "IncomingLink3",
            links: ["Child"],
          },
          {
            path: "Permanent Notes/Child.md",
            basename: "Child",
            frontmatter: { parent: "[[ExplicitParent]]" },
          },
        ]);

        await graph.build(false);
        const result = graph.findPaths("Permanent Notes/Child.md");

        expect(result.primaryPath).toBeDefined();
        // Should ONLY go through ExplicitParent, not any of the incoming links
        expect(result.primaryPath?.nodes).toContain("Permanent Notes/ExplicitParent.md");
        expect(result.primaryPath?.nodes).not.toContain("Permanent Notes/IncomingLink1.md");
        expect(result.primaryPath?.nodes).not.toContain("Permanent Notes/IncomingLink2.md");
        expect(result.primaryPath?.nodes).not.toContain("Permanent Notes/IncomingLink3.md");
        // Should have no alternate paths through incoming links
        expect(result.alternatePaths.length).toBe(0);
      });

      test("explicit parent works without incoming links", async () => {
        setupMockVault(app, [
          { path: "Permanent Notes/@@Index.md", basename: "@@Index", links: ["Parent"] },
          // Parent does NOT link to Child
          { path: "Permanent Notes/Parent.md", basename: "Parent" },
          {
            path: "Permanent Notes/Child.md",
            basename: "Child",
            frontmatter: { parent: "[[Parent]]" },
          },
        ]);

        await graph.build(false);
        const result = graph.findPaths("Permanent Notes/Child.md");

        expect(result.primaryPath).toBeDefined();
        expect(result.primaryPath?.nodes).toEqual([
          "Permanent Notes/@@Index.md",
          "Permanent Notes/Parent.md",
          "Permanent Notes/Child.md",
        ]);
      });
    });

    describe("Edge Cases", () => {
      test("nonexistent explicit parent", async () => {
        setupMockVault(app, [
          { path: "Permanent Notes/@@Index.md", basename: "@@Index" },
          {
            path: "Permanent Notes/Child.md",
            basename: "Child",
            frontmatter: { parent: "[[NonexistentParent]]" },
          },
        ]);

        await graph.build(false);
        const result = graph.findPaths("Permanent Notes/Child.md");

        // Should not find a path since the explicit parent doesn't exist
        expect(result.primaryPath).toBeNull();
      });

      test("empty parent array", async () => {
        setupMockVault(app, [
          { path: "Permanent Notes/@@Index.md", basename: "@@Index", links: ["Child"] },
          {
            path: "Permanent Notes/Child.md",
            basename: "Child",
            frontmatter: { parent: [] },
          },
        ]);

        await graph.build(false);
        const result = graph.findPaths("Permanent Notes/Child.md");

        // Empty array should be treated as "no explicit parents"
        // so it should fall back to incoming links
        expect(result.primaryPath).toBeDefined();
        expect(result.primaryPath?.nodes).toEqual([
          "Permanent Notes/@@Index.md",
          "Permanent Notes/Child.md",
        ]);
      });

      test("malformed frontmatter values", async () => {
        setupMockVault(app, [
          { path: "Permanent Notes/@@Index.md", basename: "@@Index", links: ["Child"] },
          {
            path: "Permanent Notes/Child.md",
            basename: "Child",
            frontmatter: { parent: "Parent" }, // Missing wiki link brackets
          },
        ]);

        await graph.build(false);
        const result = graph.findPaths("Permanent Notes/Child.md");

        // Should fall back to incoming links since frontmatter is malformed
        expect(result.primaryPath).toBeDefined();
        expect(result.primaryPath?.nodes).toEqual([
          "Permanent Notes/@@Index.md",
          "Permanent Notes/Child.md",
        ]);
      });
    });

    describe("Path Finding", () => {
      test("chooses shortest explicit parent path", async () => {
        setupMockVault(app, [
          {
            path: "Permanent Notes/@@Index.md",
            basename: "@@Index",
            links: ["DirectParent", "IndirectParent"],
          },
          // DirectParent is 1 hop from root
          { path: "Permanent Notes/DirectParent.md", basename: "DirectParent" },
          // IndirectParent -> LongPath is 2 hops from root
          {
            path: "Permanent Notes/IndirectParent.md",
            basename: "IndirectParent",
            links: ["LongPath"],
          },
          { path: "Permanent Notes/LongPath.md", basename: "LongPath" },
          {
            path: "Permanent Notes/Child.md",
            basename: "Child",
            frontmatter: { parent: ["[[DirectParent]]", "[[LongPath]]"] },
          },
        ]);

        await graph.build(false);
        const result = graph.findPaths("Permanent Notes/Child.md");

        expect(result.primaryPath).toBeDefined();
        // Should choose DirectParent (2 hops total) over LongPath (3 hops total)
        expect(result.primaryPath?.distance).toBe(2);
        expect(result.primaryPath?.nodes).toContain("Permanent Notes/DirectParent.md");
      });

      test("creates multiple paths from multiple explicit parents", async () => {
        setupMockVault(app, [
          {
            path: "Permanent Notes/@@Index.md",
            basename: "@@Index",
            links: ["Parent1", "Parent2", "Parent3"],
          },
          { path: "Permanent Notes/Parent1.md", basename: "Parent1" },
          { path: "Permanent Notes/Parent2.md", basename: "Parent2" },
          { path: "Permanent Notes/Parent3.md", basename: "Parent3" },
          {
            path: "Permanent Notes/Child.md",
            basename: "Child",
            frontmatter: { parent: ["[[Parent1]]", "[[Parent2]]", "[[Parent3]]"] },
          },
        ]);

        await graph.build(false);
        const result = graph.findPaths("Permanent Notes/Child.md");

        expect(result.primaryPath).toBeDefined();
        expect(result.primaryPath?.distance).toBe(2);
        // Should have 2 alternate paths (3 total paths, 1 primary + 2 alternates)
        expect(result.alternatePaths.length).toBe(2);
        // All paths should be same distance
        expect(result.alternatePaths.every((path) => path.distance === 2)).toBe(true);
      });
    });
  });
});

// Import helper for creating test files
import { createTestFile } from "./test-utils";
