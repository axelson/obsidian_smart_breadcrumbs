# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Smart Breadcrumbs is an Obsidian plugin that displays breadcrumb navigation showing the shortest path from the current note back to a configurable root/index note using Dijkstra's algorithm.

## Development Commands

### Build and Development

- `npm run dev` - Start development mode with hot reload (watches for changes)
- `npm run build` - Production build with type checking (runs `tsc -noEmit -skipLibCheck` then bundles with esbuild)
- `npm run version` - Bump version and update manifest/versions files
- `npm run release` - Create a GitHub release (build, tag, and publish)

### Testing

- `npm test` (or `bun test`) - Run the test suite
- `npm run test:watch` (or `bun test --watch`) - Run tests in watch mode

The project uses Bun as the test runner. Tests are located in the `tests/` directory:

- `tests/graph.test.ts` - Tests for graph building and node management
- `tests/pathfinding.test.ts` - Tests for Dijkstra's pathfinding algorithm
- `tests/settings.test.ts` - Tests for settings configuration
- `tests/test-utils.ts` - Mock implementations of Obsidian APIs
- `tests/setup.ts` - Test setup file that mocks the Obsidian module

**Important**: The test mocks use the "incoming links as parents" model, where parent notes link TO their children (not the other way around). When writing tests, remember:

- If @@Index should be a parent of Child, then @@Index must link to Child
- Explicit parent properties (frontmatter) take precedence over incoming links

### Code Formatting

- `npm run format` - Format all code with Prettier
- `npm run format:check` - Check if code is formatted correctly

The project uses Prettier for code formatting with the following configuration:

- 2 spaces for indentation
- Semicolons required
- Double quotes for strings
- 100 character line width
- ES5 trailing commas

### Type Checking

The build command runs TypeScript type checking before bundling. For standalone type checking during development, run:

```bash
npx tsc -noEmit -skipLibCheck
```

### Releasing

To create a new release:

1. **Update version**: Run `npm version [patch|minor|major]` to bump the version in package.json, manifest.json, and versions.json
2. **Commit changes**: Commit the version changes with `git commit -m "Bump version to X.X.X"`
3. **Create release**: Run `npm run release` to build, tag, and create a GitHub release

The release script will:

- Verify there are no uncommitted changes
- Build the plugin with type checking
- Create a git tag matching the version in manifest.json
- Push the tag to the remote repository
- Create a GitHub release with main.js and manifest.json attached

**Release options:**

- `npm run release -- --draft` - Create a draft release (not published)
- `npm run release -- --prerelease` - Mark as a prerelease version

## Architecture

### Core Components

The plugin is structured around three main files:

1. **main.ts** - Plugin entry point and UI rendering
   - `SmartBreadcrumbsPlugin` class extends Obsidian's `Plugin`
   - Manages lifecycle (onload/onunload)
   - Handles all UI rendering and breadcrumb display
   - Registers event listeners for file changes and workspace events
   - Implements debounced updates (500ms) for file modifications

2. **graph.ts** - Navigation graph and pathfinding
   - `NavigationGraph` class manages the graph data structure
   - Implements Dijkstra's algorithm for finding shortest paths
   - Handles graph building, updating, and caching
   - Nodes represent notes; edges represent parent relationships
   - Path cache for performance optimization

3. **settings.ts** - Settings UI and configuration
   - `SmartBreadcrumbsSettings` interface defines plugin configuration
   - `SmartBreadcrumbsSettingTab` provides the settings UI
   - Shows status information and graph statistics

### Key Architectural Patterns

**Graph Structure:**

- Edges are directed FROM child TO parent (reverse of link direction)
- This allows Dijkstra's algorithm to find paths FROM current note TO root
- Two types of parent relationships:
  1. Explicit parents: Defined via frontmatter properties (takes priority)
  2. Incoming links: Discovered from wiki links (fallback when no explicit parents)

**Parent Priority Rules:**

- If a note has ANY configured parent properties in frontmatter, ONLY those explicit parents are used
- If no parent properties exist, ALL incoming links are considered as potential parents
- This is implemented in `NavigationGraph.getPotentialParents()` at graph.ts:397

**Path Finding:**

- `NavigationGraph.findPaths()` (graph.ts:410) implements modified Dijkstra's algorithm
- Tracks ALL predecessors with equal distance to find multiple paths
- Returns primary path (alphabetically first) and alternate paths
- Results are cached in `pathCache` for performance

**Graph Updates:**

- Initial build: `NavigationGraph.build()` processes all markdown files in two passes
  - Pass 1: Create all nodes
  - Pass 2: Build edges (frontmatter parents and incoming links)
- Incremental updates: `NavigationGraph.updateFile()` updates single file
  - Removes old edges involving the node
  - Recreates node with new relationships
  - Clears path cache
- Updates are debounced at 500ms in main.ts:64

**UI Rendering:**

- Breadcrumbs injected into `.markdown-source-view` or `.markdown-reading-view`
- Root note displayed as 🏠 emoji
- Long names (>20 chars) truncated from middle: "FirstNine...LastNine"
- Alternative paths shown in dropdown triggered by "+N more paths" indicator
- CSS classes prefixed with `smart-breadcrumbs-`

### Event Handling

The plugin registers multiple event listeners in main.ts:

- `vault.on('modify')` - Debounced file updates (main.ts:228)
- `vault.on('create')` - New file handling with 100ms delay for metadata (main.ts:238)
- `vault.on('delete')` - File/folder deletion (main.ts:252)
- `vault.on('rename')` - File/folder rename (main.ts:268)
- `metadataCache.on('changed')` - Frontmatter changes (main.ts:288)
- `workspace.on('active-leaf-change')` - Active view changes (main.ts:303)
- `workspace.on('layout-change')` - Layout changes (main.ts:312)
- `workspace.on('file-open')` - File open events (main.ts:319)

### Build Configuration

The project uses esbuild (config in esbuild.config.mjs):

- Entry point: main.ts
- Output: main.js (bundled)
- Format: CommonJS (required by Obsidian)
- Target: ES2018
- External packages: obsidian, electron, codemirror packages
- Development mode: inline sourcemaps, watch mode
- Production mode: minified, no sourcemaps

## Important Implementation Details

### Path Normalization

All file paths are normalized to lowercase without `.md` extension for case-insensitive comparison (graph.ts:92). This ensures consistent lookups across different naming conventions.

### Scope Filtering

The `permanentNotesFolder` setting restricts which notes are:

1. Displayed in breadcrumbs
2. Considered when building paths
3. Included in the graph

Empty folder setting includes all vault notes.

### Circular References

The algorithm handles cycles gracefully through Dijkstra's visited set - nodes are only processed once.

### Cache Management

- Path cache cleared on: settings changes, file updates, node removal
- Graph rebuilt on: manual rebuild, folder rename/deletion affecting scope
- Debouncing prevents excessive rebuilds during rapid changes

### Frontmatter Parent Extraction

Wiki links extracted from parent properties support:

- Single string values: `parent: "[[Note]]"`
- Array values: `parent: ["[[Note1]]", "[[Note2]]"]`
- Multiple properties: `parent`, `up`, or any configured property
- Link formats: `[[Note]]`, `[[Note|Alias]]`, `[[Note#Section]]`

Regex pattern: `/\[\[([^\]|#]+)(?:[|#][^\]]*)?]]/g` (graph.ts:123)

## Testing the Plugin

To test changes during development:

1. Ensure the plugin is installed in an Obsidian vault's `.obsidian/plugins/smart-breadcrumbs/` directory
2. Run `npm run dev` to start watch mode
3. In Obsidian, disable and re-enable the plugin (or reload Obsidian) to see changes
4. Check the Developer Console (Ctrl+Shift+I / Cmd+Option+I) for errors or logs

## Common Development Scenarios

### Adding a New Setting

1. Update `SmartBreadcrumbsSettings` interface in settings.ts
2. Update `DEFAULT_SETTINGS` in settings.ts
3. Add UI control in `SmartBreadcrumbsSettingTab.display()` in settings.ts
4. Use the setting in graph.ts or main.ts as needed
5. Call `this.plugin.saveSettings()` in the onChange handler

### Modifying Pathfinding Algorithm

The core algorithm is in `NavigationGraph.findPaths()` (graph.ts:410). Key considerations:

- Maintain the modified Dijkstra's that tracks all equal-distance predecessors
- Preserve path reconstruction from root to current note
- Keep alphabetical tie-breaking for deterministic primary path selection
- Update path cache management if changing cache key structure

### Changing UI Display

Breadcrumb rendering is in `SmartBreadcrumbsPlugin.renderBreadcrumbs()` (main.ts:410):

- Modify CSS in `addStyles()` (main.ts:119)
- Update DOM structure in `renderBreadcrumbs()`
- Alternative paths dropdown created by `createAlternatePathsDropdown()` (main.ts:518)

### Performance Optimization

Current optimizations:

- Path caching (cleared on graph changes)
- Debounced file updates (500ms)
- Two-pass graph building (nodes first, then edges)
- Early termination in Dijkstra's when root is reached

If performance issues occur with large vaults:

- Consider using a more efficient priority queue (current uses array sorting)
- Add progress indicators for long operations
- Implement partial graph updates instead of full rebuilds
