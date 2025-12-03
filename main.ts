import {
  Plugin,
  MarkdownView,
  TFile,
  TFolder,
  WorkspaceLeaf,
  debounce,
  Debouncer,
} from "obsidian";
import {
  SmartBreadcrumbsSettings,
  DEFAULT_SETTINGS,
  SmartBreadcrumbsSettingTab,
} from "./settings";
import { NavigationGraph, BreadcrumbPath, BreadcrumbResult } from "./graph";

/**
 * Maximum length for note names before truncation
 */
const MAX_NAME_LENGTH = 20;

/**
 * Characters to preserve at start and end when truncating
 */
const TRUNCATE_PRESERVE = 9;

/**
 * CSS class prefix for styling
 */
const CSS_PREFIX = "smart-breadcrumbs";

/**
 * Smart Breadcrumbs Plugin
 *
 * Displays breadcrumb navigation showing the shortest path from the current
 * note back to a configurable root/index note.
 */
export default class SmartBreadcrumbsPlugin extends Plugin {
  settings: SmartBreadcrumbsSettings = DEFAULT_SETTINGS;
  graph: NavigationGraph | undefined;

  /** Debounced function for handling file modifications */
  private debouncedUpdate: Debouncer<[TFile], void> | undefined;

  /** Set of breadcrumb container elements for cleanup */
  private breadcrumbContainers: WeakMap<HTMLElement, HTMLElement> = new WeakMap();

  async onload(): Promise<void> {
    console.log("Loading Smart Breadcrumbs plugin");

    // Load settings
    await this.loadSettings();

    // Initialize the navigation graph
    this.graph = new NavigationGraph(this.app, this.settings);

    // Add settings tab
    this.addSettingTab(new SmartBreadcrumbsSettingTab(this.app, this));

    // Add styles
    this.addStyles();

    // Create debounced update function
    this.debouncedUpdate = debounce(
      async (file: TFile) => {
        if (!this.graph) throw "Graph not initialized";
        await this.graph.updateFile(file);
        this.refreshAllBreadcrumbs();
      },
      500,
      true
    );

    // Build graph when layout is ready
    this.app.workspace.onLayoutReady(async () => {
      if (!this.graph) throw "Graph not initialized";
      await this.graph.build(true);
      this.registerFileEvents();
      this.registerViewEvents();
      this.refreshAllBreadcrumbs();
    });
  }

  onunload(): void {
    console.log("Unloading Smart Breadcrumbs plugin");
    this.removeAllBreadcrumbs();
  }

  /**
   * Loads plugin settings from disk
   */
  async loadSettings(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  /**
   * Saves plugin settings to disk
   */
  async saveSettings(): Promise<void> {
    if (!this.graph) throw "Graph not initialized";
    await this.saveData(this.settings);
    this.graph.updateSettings(this.settings);
    this.graph.clearPathCache();
    this.refreshAllBreadcrumbs();
  }

  /**
   * Rebuilds the navigation graph
   */
  async rebuildGraph(): Promise<void> {
    if (!this.graph) throw "Graph not initialized";
    await this.graph.rebuild();
    this.refreshAllBreadcrumbs();
  }

  /**
   * Adds CSS styles for the breadcrumb display
   */
  private addStyles(): void {
    const style = document.createElement("style");
    style.id = `${CSS_PREFIX}-styles`;
    style.textContent = `
      .${CSS_PREFIX}-container {
        padding: 8px 12px;
        margin-bottom: 8px;
        background-color: var(--background-secondary);
        border-radius: 6px;
        font-size: 13px;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px;
      }

      .${CSS_PREFIX}-link {
        color: var(--text-accent);
        text-decoration: none;
        cursor: pointer;
        transition: color 0.15s ease;
      }

      .${CSS_PREFIX}-link:hover {
        color: var(--text-accent-hover);
        text-decoration: underline;
      }

      .${CSS_PREFIX}-separator {
        color: var(--text-muted);
        user-select: none;
      }

      .${CSS_PREFIX}-current {
        color: var(--text-normal);
        font-weight: 500;
      }

      .${CSS_PREFIX}-alt-indicator {
        color: var(--text-muted);
        font-size: 11px;
        margin-left: 8px;
        cursor: pointer;
        padding: 2px 6px;
        border-radius: 4px;
        background-color: var(--background-modifier-hover);
        transition: background-color 0.15s ease;
      }

      .${CSS_PREFIX}-alt-indicator:hover {
        background-color: var(--background-modifier-active-hover);
      }

      .${CSS_PREFIX}-dropdown {
        position: absolute;
        top: 100%;
        /* Hack: ideally this would be positioned to start at the same spot as the main breadcrumb list */
        left: -200px;
        z-index: 100;
        background-color: var(--background-primary);
        border: 1px solid var(--background-modifier-border);
        border-radius: 6px;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
        padding: 8px 0;
        min-width: 600px;
        max-width: 400px;
        max-height: 300px;
        overflow-y: auto;
      }

      .${CSS_PREFIX}-dropdown-item {
        padding: 6px 12px;
        cursor: pointer;
        font-size: 12px;
        color: var(--text-normal);
      }

      .${CSS_PREFIX}-dropdown-item:hover {
        background-color: var(--background-modifier-hover);
      }

      .${CSS_PREFIX}-dropdown-path {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        align-items: center;
      }

      .${CSS_PREFIX}-alt-wrapper {
        position: relative;
        display: inline-block;
      }

      .smart-breadcrumbs-warning {
        color: var(--text-warning);
      }

      .smart-breadcrumbs-success {
        color: var(--text-success);
      }
    `;
    document.head.appendChild(style);
  }

  /**
   * Registers file system event handlers
   */
  private registerFileEvents(): void {
    // Handle file modifications
    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        if (!this.graph) throw "Graph not initialized";
        if (file instanceof TFile && file.extension === "md") {
          this.debouncedUpdate && this.debouncedUpdate(file);
        }
      })
    );

    // Handle file creation
    this.registerEvent(
      this.app.vault.on("create", async (file) => {
        if (file instanceof TFile && file.extension === "md") {
          // Wait a bit for metadata to be available
          setTimeout(async () => {
            if (!this.graph) throw "Graph not initialized";
            await this.graph.updateFile(file);
            this.refreshAllBreadcrumbs();
          }, 100);
        }
      })
    );

    // Handle file deletion
    this.registerEvent(
      this.app.vault.on("delete", (file) => {
        if (!this.graph) throw "Graph not initialized";
        if (file instanceof TFile && file.extension === "md") {
          this.graph.removeFile(file.path);
          this.refreshAllBreadcrumbs();
        } else if (file instanceof TFolder) {
          // If the permanent notes folder was deleted, rebuild
          if (file.path === this.settings.permanentNotesFolder) {
            this.graph.rebuild();
          }
        }
      })
    );

    // Handle file rename
    this.registerEvent(
      this.app.vault.on("rename", async (file, oldPath) => {
        if (!this.graph) throw "Graph not initialized";
        if (file instanceof TFile && file.extension === "md") {
          this.graph.handleRename(oldPath, file);
          await this.graph.updateFile(file);
          this.refreshAllBreadcrumbs();
        } else if (file instanceof TFolder) {
          // If folder renamed, rebuild graph
          if (
            oldPath === this.settings.permanentNotesFolder ||
            file.path === this.settings.permanentNotesFolder
          ) {
            await this.graph.rebuild();
          }
        }
      })
    );

    // Handle metadata cache updates (for frontmatter changes)
    this.registerEvent(
      this.app.metadataCache.on("changed", (file) => {
        if (!this.graph) throw "Graph not initialized";
        if (file.extension === "md") {
          this.debouncedUpdate && this.debouncedUpdate(file);
        }
      })
    );
  }

  /**
   * Registers view/workspace event handlers
   */
  private registerViewEvents(): void {
    // Handle active leaf change
    this.registerEvent(
      this.app.workspace.on("active-leaf-change", (leaf) => {
        if (leaf) {
          this.updateBreadcrumbsForLeaf(leaf);
        }
      })
    );

    // Handle layout change
    this.registerEvent(
      this.app.workspace.on("layout-change", () => {
        this.refreshAllBreadcrumbs();
      })
    );

    // Handle file open
    this.registerEvent(
      this.app.workspace.on("file-open", (file) => {
        if (file) {
          this.refreshAllBreadcrumbs();
        }
      })
    );
  }

  /**
   * Refreshes breadcrumbs in all open markdown views
   */
  private refreshAllBreadcrumbs(): void {
    this.app.workspace.iterateAllLeaves((leaf) => {
      this.updateBreadcrumbsForLeaf(leaf);
    });
  }

  /**
   * Removes all breadcrumb elements
   */
  private removeAllBreadcrumbs(): void {
    const containers = document.querySelectorAll(`.${CSS_PREFIX}-container`);
    containers.forEach((el) => el.remove());
  }

  /**
   * Updates breadcrumbs for a specific workspace leaf
   */
  private updateBreadcrumbsForLeaf(leaf: WorkspaceLeaf): void {
    if (!this.graph) throw "Graph not initialized";
    const view = leaf.view;

    if (!(view instanceof MarkdownView)) {
      return;
    }

    const file = view.file;
    if (!file) {
      this.removeBreadcrumbsFromView(view);
      return;
    }

    // Check if file is in scope
    if (!this.graph.isPathInScope(file.path)) {
      this.removeBreadcrumbsFromView(view);
      return;
    }

    // Check if graph is ready
    if (!this.graph.isReady()) {
      return;
    }

    // Find paths
    const result = this.graph.findPaths(file.path);

    if (!result.primaryPath) {
      this.removeBreadcrumbsFromView(view);
      return;
    }

    // Render breadcrumbs
    this.renderBreadcrumbs(view, result);
  }

  /**
   * Removes breadcrumbs from a markdown view
   */
  private removeBreadcrumbsFromView(view: MarkdownView): void {
    const container = view.containerEl.querySelector(`.${CSS_PREFIX}-container`);
    if (container) {
      container.remove();
    }
  }

  /**
   * Truncates a note name if it exceeds the maximum length
   */
  private truncateName(name: string): string {
    if (name.length <= MAX_NAME_LENGTH) {
      return name;
    }
    const start = name.slice(0, TRUNCATE_PRESERVE);
    const end = name.slice(-TRUNCATE_PRESERVE);
    return `${start}...${end}`;
  }

  /**
   * Renders breadcrumbs for a markdown view
   */
  private renderBreadcrumbs(view: MarkdownView, result: BreadcrumbResult): void {
    if (!result.primaryPath) return;

    const path = result.primaryPath;
    const contentEl = view.containerEl.querySelector(".markdown-source-view") ||
                      view.containerEl.querySelector(".markdown-reading-view");

    if (!contentEl) return;

    // Remove existing breadcrumbs
    this.removeBreadcrumbsFromView(view);

    // Create container
    const container = document.createElement("div");
    container.className = `${CSS_PREFIX}-container`;

    // Render each segment
    for (let i = 0; i < path.nodes.length; i++) {
      const nodePath = path.nodes[i];
      const nodeName = path.names[i];
      const isRoot = i === 0;
      const isCurrent = i === path.nodes.length - 1;

      if (i > 0) {
        // Add separator
        const separator = document.createElement("span");
        separator.className = `${CSS_PREFIX}-separator`;
        separator.textContent = this.settings.breadcrumbSeparator;
        container.appendChild(separator);
      }

      if (isCurrent) {
        // Current note (no link)
        const currentEl = document.createElement("span");
        currentEl.className = `${CSS_PREFIX}-current`;
        currentEl.textContent = this.truncateName(nodeName);
        currentEl.title = nodeName;
        container.appendChild(currentEl);
      } else {
        // Clickable link
        const link = document.createElement("a");
        link.className = `${CSS_PREFIX}-link`;
        link.textContent = isRoot ? "🏠" : this.truncateName(nodeName);
        link.title = nodeName;
        link.href = "#";
        link.addEventListener("click", (e) => {
          e.preventDefault();
          this.navigateToNote(nodePath);
        });
        container.appendChild(link);
      }
    }

    // Add alternative paths indicator if applicable
    if (result.alternatePaths.length > 0) {
      const altWrapper = document.createElement("span");
      altWrapper.className = `${CSS_PREFIX}-alt-wrapper`;

      const altIndicator = document.createElement("span");
      altIndicator.className = `${CSS_PREFIX}-alt-indicator`;
      altIndicator.textContent = `+${result.alternatePaths.length} more path${result.alternatePaths.length > 1 ? "s" : ""}`;

      let dropdownVisible = false;
      let dropdown: HTMLElement | null = null;

      altIndicator.addEventListener("click", (e) => {
        e.stopPropagation();

        if (dropdownVisible && dropdown) {
          dropdown.remove();
          dropdown = null;
          dropdownVisible = false;
          return;
        }

        dropdown = this.createAlternatePathsDropdown(result.alternatePaths);
        altWrapper.appendChild(dropdown);
        dropdownVisible = true;

        // Close dropdown when clicking outside
        const closeHandler = (evt: MouseEvent) => {
          if (dropdown && !dropdown.contains(evt.target as Node) && evt.target !== altIndicator) {
            dropdown.remove();
            dropdown = null;
            dropdownVisible = false;
            document.removeEventListener("click", closeHandler);
          }
        };

        setTimeout(() => {
          document.addEventListener("click", closeHandler);
        }, 0);
      });

      altWrapper.appendChild(altIndicator);
      container.appendChild(altWrapper);
    }

    // Insert breadcrumbs at the top of the content area
    const parentEl = contentEl.parentElement;
    if (parentEl) {
      parentEl.insertBefore(container, contentEl);
    }
  }

  /**
   * Creates a dropdown element showing alternative paths
   */
  private createAlternatePathsDropdown(paths: BreadcrumbPath[]): HTMLElement {
    const dropdown = document.createElement("div");
    dropdown.className = `${CSS_PREFIX}-dropdown`;

    for (const path of paths) {
      const item = document.createElement("div");
      item.className = `${CSS_PREFIX}-dropdown-item`;

      const pathDisplay = document.createElement("div");
      pathDisplay.className = `${CSS_PREFIX}-dropdown-path`;

      for (let i = 0; i < path.nodes.length; i++) {
        const isRoot = i === 0;
        const isCurrent = i === path.nodes.length - 1;

        if (i > 0) {
          const sep = document.createElement("span");
          sep.className = `${CSS_PREFIX}-separator`;
          sep.textContent = this.settings.breadcrumbSeparator;
          pathDisplay.appendChild(sep);
        }

        const segment = document.createElement("span");
        if (isCurrent) {
          segment.className = `${CSS_PREFIX}-current`;
        } else {
          segment.className = `${CSS_PREFIX}-link`;
        }
        segment.textContent = isRoot ? "🏠" : this.truncateName(path.names[i]);
        segment.title = path.names[i];
        pathDisplay.appendChild(segment);
      }

      item.appendChild(pathDisplay);

      // Make the entire row clickable to navigate via the alternate path
      // (opens the note right before the current note in that path)
      if (path.nodes.length > 1) {
        item.addEventListener("click", () => {
          // Navigate to the parent in this alternate path (second to last)
          const parentPath = path.nodes[path.nodes.length - 2];
          this.navigateToNote(parentPath);
        });
      }

      dropdown.appendChild(item);
    }

    return dropdown;
  }

  /**
   * Navigates to a note by its file path
   */
  private async navigateToNote(filePath: string): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(filePath);
    if (file instanceof TFile) {
      await this.app.workspace.getLeaf(false).openFile(file);
    }
  }
}
