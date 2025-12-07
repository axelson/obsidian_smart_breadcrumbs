import { App, TFile, Notice } from "obsidian";
import type { SmartBreadcrumbsSettings } from "./settings";
import { DirectedGraph } from "graphology";

/**
 * Attributes stored on each node in the graph
 */
interface NodeAttributes {
  /** Original file path */
  path: string;
  /** Display name (basename without .md) */
  name: string;
  /** Whether this node has any explicit parent properties set */
  hasExplicitParents: boolean;
}

/**
 * Represents a path from a note back to the root
 */
export interface BreadcrumbPath {
  /** Array of note paths from current note to root (inclusive) */
  nodes: string[];
  /** Array of display names corresponding to nodes */
  names: string[];
  /** Total distance (number of hops) */
  distance: number;
}

/**
 * Result of finding breadcrumb paths
 */
export interface BreadcrumbResult {
  /** Primary path to display */
  primaryPath: BreadcrumbPath | null;
  /** Alternative paths with the same minimal distance */
  alternatePaths: BreadcrumbPath[];
  /** Error message if something went wrong */
  error?: string;
}

/**
 * Statistics about the graph
 */
export interface GraphStats {
  nodeCount: number;
  edgeCount: number;
}

/**
 * Navigation graph for computing breadcrumb paths using Dijkstra's algorithm.
 *
 * The graph represents notes as nodes and links/parent relationships as edges.
 * Edges are directed from child to parent (reverse of link direction) so that
 * Dijkstra's algorithm can find the shortest path FROM a note TO the root.
 */
export class NavigationGraph {
  private app: App;
  private settings: SmartBreadcrumbsSettings;

  /** Directed graph storing nodes and edges */
  private graph: DirectedGraph<NodeAttributes> = new DirectedGraph();

  /** Cache of computed paths: normalized path -> BreadcrumbResult */
  private pathCache: Map<string, BreadcrumbResult> = new Map();

  /** Normalized path of the root note */
  private rootPath: string | null = null;

  /** Whether the graph has been built */
  private isBuilt: boolean = false;

  constructor(app: App, settings: SmartBreadcrumbsSettings) {
    this.app = app;
    this.settings = settings;
  }

  /**
   * Updates the settings reference
   */
  updateSettings(settings: SmartBreadcrumbsSettings): void {
    this.settings = settings;
  }

  /**
   * Normalizes a path for case-insensitive comparison
   */
  private normalizePath(path: string): string {
    return path.toLowerCase().replace(/\.md$/i, "");
  }

  /**
   * Normalizes a note name for case-insensitive comparison
   */
  private normalizeName(name: string): string {
    return name.toLowerCase().replace(/\.md$/i, "");
  }

  /**
   * Checks if a file is within the permanent notes folder
   */
  private isInPermanentNotesFolder(file: TFile): boolean {
    const folder = this.settings.permanentNotesFolder;
    if (!folder || folder.trim() === "") {
      return true; // If no folder specified, include all notes
    }
    // Check if the file path starts with the folder path
    const normalizedFolder = folder.replace(/\/$/, ""); // Remove trailing slash
    return file.path.startsWith(normalizedFolder + "/") || file.parent?.path === normalizedFolder;
  }

  /**
   * Extracts wiki links from a frontmatter property value.
   * Handles both single values and arrays.
   */
  private extractWikiLinksFromProperty(value: unknown): string[] {
    const links: string[] = [];
    const wikiLinkRegex = /\[\[([^\]|#]+)(?:[|#][^\]]*)?]]/g;

    const extractFromString = (str: string) => {
      let match;
      while ((match = wikiLinkRegex.exec(str)) !== null) {
        links.push(match[1].trim());
      }
    };

    if (typeof value === "string") {
      extractFromString(value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === "string") {
          extractFromString(item);
        }
      }
    }

    return links;
  }

  /**
   * Resolves a link text to a normalized path
   */
  private resolveLinkToNormalizedPath(linkText: string, sourcePath: string): string | null {
    const file = this.app.metadataCache.getFirstLinkpathDest(linkText, sourcePath);
    if (file && file instanceof TFile) {
      return this.normalizePath(file.path);
    }
    return null;
  }

  /**
   * Builds the navigation graph from all notes in the vault.
   * Shows a progress notice during initial build.
   */
  async build(showProgress: boolean = true): Promise<void> {
    let notice: Notice | null = null;

    if (showProgress) {
      notice = new Notice("Smart Breadcrumbs: Building navigation graph...", 0);
    }

    try {
      this.graph.clear();
      this.pathCache.clear();
      this.rootPath = null;

      // Get all markdown files
      const allFiles = this.app.vault.getMarkdownFiles();

      // Filter to only files in the permanent notes folder
      const files = allFiles.filter((f) => this.isInPermanentNotesFolder(f));

      if (showProgress && notice) {
        notice.setMessage(`Smart Breadcrumbs: Processing ${files.length} notes...`);
      }

      // First pass: Create all nodes
      for (const file of files) {
        const normalizedPath = this.normalizePath(file.path);
        this.graph.addNode(normalizedPath, {
          path: file.path,
          name: file.basename,
          hasExplicitParents: false,
        });

        // Check if this is the root note
        if (this.normalizeName(file.basename) === this.normalizeName(this.settings.rootNoteName)) {
          this.rootPath = normalizedPath;
        }
      }

      // Second pass: Build edges
      // First, collect explicit parents for all nodes
      for (const file of files) {
        const normalizedPath = this.normalizePath(file.path);
        const metadata = this.app.metadataCache.getFileCache(file);

        if (!metadata) continue;

        // Process frontmatter parent properties
        if (metadata.frontmatter) {
          for (const prop of this.settings.parentProperties) {
            const value = metadata.frontmatter[prop];
            if (value !== undefined && value !== null) {
              const parentLinks = this.extractWikiLinksFromProperty(value);
              for (const linkText of parentLinks) {
                const parentPath = this.resolveLinkToNormalizedPath(linkText, file.path);
                if (parentPath && this.graph.hasNode(parentPath)) {
                  // Add edge from child to parent
                  this.graph.addEdge(normalizedPath, parentPath);
                  // Mark this node as having explicit parents
                  this.graph.setNodeAttribute(normalizedPath, "hasExplicitParents", true);
                }
              }
            }
          }
        }
      }

      // Third pass: Add incoming link edges (only for nodes without explicit parents)
      for (const file of files) {
        const normalizedPath = this.normalizePath(file.path);
        const metadata = this.app.metadataCache.getFileCache(file);

        if (!metadata || !metadata.links) continue;

        // Process outgoing links to build incoming links for other notes
        // We create edges FROM target TO source (reverse direction)
        // because we want to find paths FROM current note TO root
        for (const link of metadata.links) {
          const targetPath = this.resolveLinkToNormalizedPath(link.link, file.path);
          if (targetPath && this.graph.hasNode(targetPath)) {
            // Only add incoming link edge if target doesn't have explicit parents
            const targetHasExplicitParents = this.graph.getNodeAttribute(
              targetPath,
              "hasExplicitParents"
            );
            if (!targetHasExplicitParents) {
              // The current file links to targetPath
              // So current file is a potential parent of targetPath (via incoming link)
              // Add edge from target to source (child to parent) if it doesn't already exist
              if (!this.graph.hasEdge(targetPath, normalizedPath)) {
                this.graph.addEdge(targetPath, normalizedPath);
              }
            }
          }
        }
      }

      this.isBuilt = true;

      if (showProgress && notice) {
        const stats = this.getStats();
        notice.setMessage(`Smart Breadcrumbs: Graph built with ${stats.nodeCount} notes`);
        setTimeout(() => notice?.hide(), 2000);
      }
    } catch (error) {
      console.error("Smart Breadcrumbs: Error building graph", error);
      if (notice) {
        notice.setMessage("Smart Breadcrumbs: Error building graph");
        setTimeout(() => notice?.hide(), 3000);
      }
    }
  }

  /**
   * Rebuilds the graph (clears cache first)
   */
  async rebuild(): Promise<void> {
    await this.build(true);
  }

  /**
   * Updates the graph for a single file change
   */
  async updateFile(file: TFile): Promise<void> {
    if (!this.isBuilt) return;

    const isInFolder = this.isInPermanentNotesFolder(file);
    const normalizedPath = this.normalizePath(file.path);
    const hasNode = this.graph.hasNode(normalizedPath);

    if (!isInFolder) {
      // File is not in our folder - remove it if it was tracked
      if (hasNode) {
        this.removeNode(normalizedPath);
      }
      return;
    }

    // Clear path cache since relationships may have changed
    this.pathCache.clear();

    // Capture edges before dropping the node (from other nodes pointing to this node)
    const outgoingEdges: string[] = hasNode ? this.graph.outNeighbors(normalizedPath) : [];

    // Drop the node if it exists, then re-add it
    // This ensures we rebuild edges correctly without clearing edges from other nodes
    if (hasNode) {
      this.graph.dropNode(normalizedPath);
    }

    // Add the node (fresh)
    this.graph.addNode(normalizedPath, {
      path: file.path,
      name: file.basename,
      hasExplicitParents: false,
    });

    // Process explicit parents from frontmatter
    const metadata = this.app.metadataCache.getFileCache(file);
    if (metadata?.frontmatter) {
      for (const prop of this.settings.parentProperties) {
        const value = metadata.frontmatter[prop];
        if (value !== undefined && value !== null) {
          const parentLinks = this.extractWikiLinksFromProperty(value);
          for (const linkText of parentLinks) {
            const parentPath = this.resolveLinkToNormalizedPath(linkText, file.path);
            if (parentPath && this.graph.hasNode(parentPath)) {
              // Add edge from child to parent
              this.graph.addEdge(normalizedPath, parentPath);
              this.graph.setNodeAttribute(normalizedPath, "hasExplicitParents", true);
            }
          }
        }
      }
    }

    // Update incoming links for notes this file links to (only if no explicit parents)
    const hasExplicitParents = this.graph.getNodeAttribute(normalizedPath, "hasExplicitParents");
    if (!hasExplicitParents && metadata?.links) {
      for (const link of metadata.links) {
        const targetPath = this.resolveLinkToNormalizedPath(link.link, file.path);
        if (targetPath && this.graph.hasNode(targetPath)) {
          // Only add if target doesn't have explicit parents
          const targetHasExplicitParents = this.graph.getNodeAttribute(
            targetPath,
            "hasExplicitParents"
          );
          if (!targetHasExplicitParents) {
            // Add edge only if it doesn't already exist (handles duplicate links)
            if (!this.graph.hasEdge(targetPath, normalizedPath)) {
              this.graph.addEdge(targetPath, normalizedPath);
            }
          }
        }
      }
    }

    // Restore edges that were captured before dropping the node
    // Only restore if this node doesn't have explicit parents
    const updatedHasExplicitParents = this.graph.getNodeAttribute(
      normalizedPath,
      "hasExplicitParents"
    );
    if (!updatedHasExplicitParents) {
      // Restore outgoing edges (edges for notes point to this node, i.e. parents)
      for (const targetNode of outgoingEdges) {
        // Only restore edge if the target node still exists and edge doesn't already exist
        if (this.graph.hasNode(targetNode) && !this.graph.hasEdge(normalizedPath, targetNode)) {
          this.graph.addEdge(normalizedPath, targetNode);
        }
      }
    }

    // Check if this is the root note
    if (this.normalizeName(file.basename) === this.normalizeName(this.settings.rootNoteName)) {
      this.rootPath = normalizedPath;
    }
  }

  /**
   * Removes a node from the graph
   */
  removeNode(normalizedPath: string): void {
    if (!this.isBuilt) return;

    // Clear path cache
    this.pathCache.clear();

    // Remove the node (this also removes all edges)
    if (this.graph.hasNode(normalizedPath)) {
      this.graph.dropNode(normalizedPath);
    }

    // Update root if necessary
    if (this.rootPath === normalizedPath) {
      this.rootPath = null;
      // Try to find the root again
      this.graph.forEachNode((node, attributes) => {
        if (
          this.normalizeName(attributes.name) === this.normalizeName(this.settings.rootNoteName)
        ) {
          this.rootPath = node;
          return true; // Break out of loop
        }
      });
    }
  }

  /**
   * Removes a file from the graph
   */
  removeFile(path: string): void {
    this.removeNode(this.normalizePath(path));
  }

  /**
   * Handles file rename
   */
  handleRename(oldPath: string, _newFile: TFile): void {
    this.removeFile(oldPath);
    // The file will be re-added through updateFile when triggered
  }

  /**
   * Gets the potential parents for a node.
   * Returns the outgoing neighbors (nodes this node points to).
   * Note: If a node has explicit parents, only those edges exist in the graph.
   */
  private getPotentialParents(nodeId: string): string[] {
    return this.graph.outNeighbors(nodeId);
  }

  /**
   * Finds all shortest paths from a note to the root using Dijkstra's algorithm.
   *
   * This implementation finds ALL paths with the minimal distance, not just one.
   * It uses a modified Dijkstra's that tracks all predecessors with equal distance.
   */
  findPaths(filePath: string): BreadcrumbResult {
    const normalizedPath = this.normalizePath(filePath);

    // Check cache first
    const cached = this.pathCache.get(normalizedPath);
    if (cached) {
      return cached;
    }

    // Validate graph state
    if (!this.isBuilt) {
      return { primaryPath: null, alternatePaths: [], error: "Graph not built" };
    }

    if (!this.rootPath) {
      return { primaryPath: null, alternatePaths: [], error: "Root note not found" };
    }

    if (!this.graph.hasNode(normalizedPath)) {
      return { primaryPath: null, alternatePaths: [], error: "Note not in graph" };
    }

    // Don't show breadcrumbs on root note
    if (normalizedPath === this.rootPath) {
      return { primaryPath: null, alternatePaths: [] };
    }

    // Dijkstra's algorithm with tracking of all equal-distance predecessors
    const distances: Map<string, number> = new Map();
    const predecessors: Map<string, Set<string>> = new Map();
    const visited: Set<string> = new Set();

    // Priority queue: [distance, path]
    // Using array and sorting (simple implementation)
    const queue: [number, string][] = [[0, normalizedPath]];

    distances.set(normalizedPath, 0);
    predecessors.set(normalizedPath, new Set());

    while (queue.length > 0) {
      // Sort by distance and get minimum
      queue.sort((a, b) => a[0] - b[0]);
      const [currentDist, currentPath] = queue.shift()!;

      if (visited.has(currentPath)) continue;
      visited.add(currentPath);

      // If we reached the root, we can stop exploring further
      // (but we continue to find all paths with the same distance)
      if (currentPath === this.rootPath) continue;

      if (!this.graph.hasNode(currentPath)) continue;

      // Get potential parents (outgoing neighbors)
      const parents = this.getPotentialParents(currentPath);

      for (const parentPath of parents) {
        if (!this.graph.hasNode(parentPath)) continue;

        const newDist = currentDist + 1;
        const existingDist = distances.get(parentPath);

        if (existingDist === undefined || newDist < existingDist) {
          // Found a shorter path
          distances.set(parentPath, newDist);
          predecessors.set(parentPath, new Set([currentPath]));
          queue.push([newDist, parentPath]);
        } else if (newDist === existingDist) {
          // Found an equal-length path
          predecessors.get(parentPath)?.add(currentPath);
        }
      }
    }

    // Check if we found a path to the root
    const rootDistance = distances.get(this.rootPath);
    if (rootDistance === undefined) {
      const result: BreadcrumbResult = { primaryPath: null, alternatePaths: [] };
      this.pathCache.set(normalizedPath, result);
      return result;
    }

    // Reconstruct all paths from root back to start
    const allPaths: BreadcrumbPath[] = [];

    const reconstructPaths = (current: string, pathSoFar: string[]): void => {
      pathSoFar.push(current);

      if (current === normalizedPath) {
        const path = [...pathSoFar];
        const names = path.map((p) => {
          if (this.graph.hasNode(p)) {
            return this.graph.getNodeAttribute(p, "name");
          }
          return p;
        });
        allPaths.push({
          nodes: path.map((p) => {
            if (this.graph.hasNode(p)) {
              return this.graph.getNodeAttribute(p, "path");
            }
            return p;
          }),
          names,
          distance: rootDistance,
        });
      } else {
        // Continue reconstruction
        const preds = predecessors.get(current);
        if (preds) {
          for (const pred of preds) {
            reconstructPaths(pred, [...pathSoFar]);
          }
        }
      }
    };

    reconstructPaths(this.rootPath, []);

    // Sort paths alphabetically for tie-breaking
    allPaths.sort((a, b) => {
      // Compare path segments from start to end
      for (let i = 0; i < Math.min(a.names.length, b.names.length); i++) {
        const cmp = a.names[i].localeCompare(b.names[i]);
        if (cmp !== 0) return cmp;
      }
      return a.names.length - b.names.length;
    });

    const result: BreadcrumbResult = {
      primaryPath: allPaths[0] || null,
      alternatePaths: allPaths.slice(1),
    };

    this.pathCache.set(normalizedPath, result);
    return result;
  }

  /**
   * Clears the path cache
   */
  clearPathCache(): void {
    this.pathCache.clear();
  }

  /**
   * Gets statistics about the graph
   */
  getStats(): GraphStats {
    return {
      nodeCount: this.graph.order,
      edgeCount: this.graph.size,
    };
  }

  /**
   * Checks if a file path is within the permanent notes folder
   */
  isPathInScope(filePath: string): boolean {
    const folder = this.settings.permanentNotesFolder;
    if (!folder || folder.trim() === "") {
      return true;
    }
    const normalizedFolder = folder.replace(/\/$/, "");
    const normalizedPath = filePath.replace(/\/$/, "");
    return (
      normalizedPath.startsWith(normalizedFolder + "/") ||
      normalizedPath.split("/").slice(0, -1).join("/") === normalizedFolder
    );
  }

  /**
   * Gets the root note path
   */
  getRootPath(): string | null {
    if (this.rootPath && this.graph.hasNode(this.rootPath)) {
      return this.graph.getNodeAttribute(this.rootPath, "path");
    }
    return null;
  }

  /**
   * Checks if the graph has been built
   */
  isReady(): boolean {
    return this.isBuilt;
  }
}
