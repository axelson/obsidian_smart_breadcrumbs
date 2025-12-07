import { describe, test, expect, beforeEach } from "bun:test";
import { NavigationGraph } from "../graph";
import { MockApp, setupMockVault } from "./test-utils";
import { DEFAULT_SETTINGS } from "../settings";

describe("Pathfinding Algorithm", () => {
  let app: MockApp;
  let graph: NavigationGraph;

  beforeEach(() => {
    app = new MockApp();
    graph = new NavigationGraph(app as any, DEFAULT_SETTINGS);
  });

  describe("Basic Path Finding", () => {
    test("finds direct path to root", async () => {
      // Note: Parent links TO child (incoming links model)
      setupMockVault(app, [
        { path: "Permanent Notes/@@Index.md", basename: "@@Index", links: ["Child"] },
        { path: "Permanent Notes/Child.md", basename: "Child" },
      ]);

      await graph.build(false);
      const result = graph.findPaths("Permanent Notes/Child.md");

      expect(result.primaryPath).toBeDefined();
      expect(result.primaryPath?.nodes).toHaveLength(2);
      expect(result.primaryPath?.distance).toBe(1);
      expect(result.primaryPath?.nodes).toEqual([
        "Permanent Notes/@@Index.md",
        "Permanent Notes/Child.md",
      ]);
    });

    test("finds shortest path through multiple hops", async () => {
      // Chain: @@Index -> Level1 -> Level2 -> Level3
      setupMockVault(app, [
        { path: "Permanent Notes/@@Index.md", basename: "@@Index", links: ["Level1"] },
        { path: "Permanent Notes/Level1.md", basename: "Level1", links: ["Level2"] },
        { path: "Permanent Notes/Level2.md", basename: "Level2", links: ["Level3"] },
        { path: "Permanent Notes/Level3.md", basename: "Level3" },
      ]);

      await graph.build(false);
      const result = graph.findPaths("Permanent Notes/Level3.md");

      expect(result.primaryPath).toBeDefined();
      expect(result.primaryPath?.distance).toBe(3);
      expect(result.primaryPath?.nodes).toEqual([
        "Permanent Notes/@@Index.md",
        "Permanent Notes/Level1.md",
        "Permanent Notes/Level2.md",
        "Permanent Notes/Level3.md",
      ]);
    });

    test("returns null for notes without path to root", async () => {
      setupMockVault(app, [
        { path: "Permanent Notes/@@Index.md", basename: "@@Index" },
        { path: "Permanent Notes/Orphan.md", basename: "Orphan" }, // No links
      ]);

      await graph.build(false);
      const result = graph.findPaths("Permanent Notes/Orphan.md");

      expect(result.primaryPath).toBeNull();
    });

    test("does not show breadcrumbs on root note itself", async () => {
      setupMockVault(app, [{ path: "Permanent Notes/@@Index.md", basename: "@@Index" }]);

      await graph.build(false);
      const result = graph.findPaths("Permanent Notes/@@Index.md");

      expect(result.primaryPath).toBeNull();
    });
  });

  describe("Shortest Path Selection", () => {
    test("chooses shortest path when multiple paths exist", async () => {
      setupMockVault(app, [
        {
          path: "Permanent Notes/@@Index.md",
          basename: "@@Index",
          links: ["DirectParent", "IndirectParent"],
        },
        // Direct path (distance 1): @@Index -> DirectParent -> Child
        { path: "Permanent Notes/DirectParent.md", basename: "DirectParent", links: ["Child"] },
        // Longer path (distance 2): @@Index -> IndirectParent -> LongParent -> Child
        {
          path: "Permanent Notes/IndirectParent.md",
          basename: "IndirectParent",
          links: ["LongParent"],
        },
        { path: "Permanent Notes/LongParent.md", basename: "LongParent", links: ["Child"] },
        { path: "Permanent Notes/Child.md", basename: "Child" },
      ]);

      await graph.build(false);
      const result = graph.findPaths("Permanent Notes/Child.md");

      expect(result.primaryPath).toBeDefined();
      expect(result.primaryPath?.distance).toBe(2); // Root -> DirectParent -> Child
      expect(result.primaryPath?.nodes).toContain("Permanent Notes/DirectParent.md");
    });

    test("detects multiple equal-length paths", async () => {
      setupMockVault(app, [
        { path: "Permanent Notes/@@Index.md", basename: "@@Index", links: ["Parent1", "Parent2"] },
        { path: "Permanent Notes/Parent1.md", basename: "Parent1", links: ["Child"] },
        { path: "Permanent Notes/Parent2.md", basename: "Parent2", links: ["Child"] },
        { path: "Permanent Notes/Child.md", basename: "Child" },
      ]);

      await graph.build(false);
      const result = graph.findPaths("Permanent Notes/Child.md");

      expect(result.primaryPath).toBeDefined();
      expect(result.primaryPath?.distance).toBe(2);
      // Should have at least one alternate path
      expect(result.alternatePaths.length).toBeGreaterThanOrEqual(1);
    });

    test("sorts alternate paths alphabetically", async () => {
      setupMockVault(app, [
        { path: "Permanent Notes/@@Index.md", basename: "@@Index", links: ["Zebra", "Apple"] },
        { path: "Permanent Notes/Zebra.md", basename: "Zebra", links: ["Child"] },
        { path: "Permanent Notes/Apple.md", basename: "Apple", links: ["Child"] },
        { path: "Permanent Notes/Child.md", basename: "Child" },
      ]);

      await graph.build(false);
      const result = graph.findPaths("Permanent Notes/Child.md");

      expect(result.primaryPath).toBeDefined();
      // Primary path should go through Apple (alphabetically first)
      expect(result.primaryPath?.nodes).toContain("Permanent Notes/Apple.md");
      // Alternate path should go through Zebra
      expect(result.alternatePaths[0]?.nodes).toContain("Permanent Notes/Zebra.md");
    });
  });

  describe("Path Caching", () => {
    test("caches computed paths for performance", async () => {
      setupMockVault(app, [
        { path: "Permanent Notes/@@Index.md", basename: "@@Index", links: ["Child"] },
        { path: "Permanent Notes/Child.md", basename: "Child" },
      ]);

      await graph.build(false);

      // First call
      const result1 = graph.findPaths("Permanent Notes/Child.md");
      // Second call should return cached result
      const result2 = graph.findPaths("Permanent Notes/Child.md");

      expect(result1).toBe(result2); // Should be same object reference
    });

    test("clears cache when settings change", async () => {
      setupMockVault(app, [
        { path: "Permanent Notes/@@Index.md", basename: "@@Index", links: ["Child"] },
        { path: "Permanent Notes/Child.md", basename: "Child" },
      ]);

      await graph.build(false);
      const result1 = graph.findPaths("Permanent Notes/Child.md");

      graph.clearPathCache();
      const result2 = graph.findPaths("Permanent Notes/Child.md");

      expect(result1).not.toBe(result2); // Should be different object references
      // But should have the same data
      expect(result1.primaryPath?.nodes).toEqual(result2.primaryPath?.nodes);
    });
  });

  describe("Edge Cases", () => {
    test("handles circular references without infinite loop", async () => {
      setupMockVault(app, [
        { path: "Permanent Notes/@@Index.md", basename: "@@Index", links: ["A"] },
        { path: "Permanent Notes/A.md", basename: "A", links: ["B"] },
        { path: "Permanent Notes/B.md", basename: "B", links: ["C"] },
        { path: "Permanent Notes/C.md", basename: "C", links: ["A"] }, // Circular: A->B->C->A
      ]);

      await graph.build(false);

      // Should still find path to root despite cycle
      const result = graph.findPaths("Permanent Notes/A.md");
      expect(result.primaryPath).toBeDefined();
      expect(result.primaryPath?.distance).toBe(1);
    });

    test("handles empty graph", async () => {
      setupMockVault(app, []);

      await graph.build(false);
      const stats = graph.getStats();

      expect(stats.nodeCount).toBe(0);
      expect(stats.edgeCount).toBe(0);
    });

    test("handles missing root note", async () => {
      setupMockVault(app, [{ path: "Permanent Notes/Note1.md", basename: "Note1" }]);

      await graph.build(false);
      const result = graph.findPaths("Permanent Notes/Note1.md");

      expect(result.primaryPath).toBeNull();
      expect(result.error).toBe("Root note not found");
    });
  });
});
