// Import TFile from the mocked obsidian module
// At runtime this will be the mocked version from setup.ts
import { TFile } from "obsidian";

/**
 * Mock implementation of Obsidian's App class for testing
 */
export class MockApp {
  vault: MockVault;
  metadataCache: MockMetadataCache;
  workspace: MockWorkspace;

  constructor() {
    this.vault = new MockVault();
    this.metadataCache = new MockMetadataCache();
    this.metadataCache.setVault(this.vault);
    this.workspace = new MockWorkspace();
  }
}

/**
 * Extended TFile for testing - uses the mocked TFile from setup.ts
 * The type assertion is needed because TypeScript sees the real Obsidian types,
 * but at runtime we get the mocked version which has a different constructor signature
 */
export class MockTFile extends TFile {
  constructor(path: string, basename?: string) {
    // @ts-ignore - The mocked TFile constructor accepts a path argument
    super(path);
    if (basename) {
      this.basename = basename;
    }
  }
}

/**
 * Mock implementation of Obsidian's Vault
 */
export class MockVault {
  private files: Map<string, MockTFile> = new Map();

  getMarkdownFiles(): MockTFile[] {
    return Array.from(this.files.values());
  }

  getAbstractFileByPath(path: string): MockTFile | null {
    return this.files.get(path) || null;
  }

  addFile(file: MockTFile): void {
    this.files.set(file.path, file);
  }

  removeFile(path: string): void {
    this.files.delete(path);
  }

  clear(): void {
    this.files.clear();
  }
}

/**
 * Mock implementation of Obsidian's MetadataCache
 */
export class MockMetadataCache {
  private cache: Map<string, MockFileCache> = new Map();
  private vault: MockVault | null = null;

  setVault(vault: MockVault): void {
    this.vault = vault;
  }

  getFileCache(file: MockTFile): MockFileCache | null {
    return this.cache.get(file.path) || null;
  }

  getFirstLinkpathDest(linkpath: string, sourcePath: string): MockTFile | null {
    // Simple implementation: just look for a file with matching basename
    const normalizedLink = linkpath.toLowerCase().replace(/\.md$/i, "");

    if (this.vault) {
      const files = this.vault.getMarkdownFiles();
      for (const file of files) {
        const basename = file.basename.toLowerCase();
        if (basename === normalizedLink) {
          return file;
        }
      }
    }

    // Fallback: check cache
    for (const [path, _] of this.cache) {
      const basename = path.split("/").pop()?.replace(/\.md$/i, "").toLowerCase();
      if (basename === normalizedLink) {
        return new MockTFile(path);
      }
    }
    return null;
  }

  setFileCache(path: string, cache: MockFileCache): void {
    this.cache.set(path, cache);
  }

  clear(): void {
    this.cache.clear();
  }
}

/**
 * Mock implementation of Obsidian's Workspace
 */
export class MockWorkspace {
  onLayoutReady(callback: () => void): void {
    // Immediately invoke for testing
    callback();
  }
}

/**
 * Mock implementation of file metadata cache
 */
export interface MockFileCache {
  frontmatter?: Record<string, unknown>;
  links?: Array<{ link: string }>;
}

/**
 * Creates a test file with metadata
 */
export function createTestFile(
  path: string,
  options?: {
    basename?: string;
    frontmatter?: Record<string, unknown>;
    links?: string[];
  }
): { file: MockTFile; cache: MockFileCache } {
  const file = new MockTFile(path, options?.basename);
  const cache: MockFileCache = {
    frontmatter: options?.frontmatter,
    links: options?.links?.map((link) => ({ link })),
  };
  return { file, cache };
}

/**
 * Sets up a mock vault with test files
 */
export function setupMockVault(
  app: MockApp,
  files: Array<{
    path: string;
    basename?: string;
    frontmatter?: Record<string, unknown>;
    links?: string[];
  }>
): void {
  app.vault.clear();
  app.metadataCache.clear();

  for (const fileData of files) {
    const { file, cache } = createTestFile(fileData.path, fileData);
    app.vault.addFile(file);
    app.metadataCache.setFileCache(file.path, cache);
  }
}
