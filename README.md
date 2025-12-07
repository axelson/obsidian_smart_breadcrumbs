# Smart Breadcrumbs

An Obsidian plugin that displays breadcrumb navigation showing the shortest path from the current note back to a configurable root/index note.

## Features

- **Shortest Path Navigation**: Uses Dijkstra's algorithm to find the optimal path from any note back to your root/index note
- **Parent Property Support**: Define explicit parent relationships using frontmatter properties
- **Link-Based Discovery**: Automatically discovers paths through wiki links when no explicit parent is defined
  - This link-based graph structure uses an "incoming links as parents" model, where parent notes link TO their children (not the other way around). For example: if @@Index should be a parent of Child, then @@Index must link to Child
- **Multiple Path Detection**: Shows alternative paths when multiple equal-length paths exist
- **Customizable Display**: Configure the root note, folder scope, parent properties, and separator
- **Performance Optimized**: Caches the navigation graph and computes paths efficiently

## Example Display

```
🏠 > School Subjects > Psychology > Myers Briggs
```

## Installation

### From Source

1. Clone this repository into your vault's `.obsidian/plugins/` directory:

   ```bash
   cd /path/to/your/vault/.obsidian/plugins
   git clone <repository-url> smart-breadcrumbs
   cd smart-breadcrumbs
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Build the plugin:

   ```bash
   npm run build
   ```

4. Enable the plugin in Obsidian:
   - Open Obsidian Settings
   - Go to Community Plugins
   - Enable "Smart Breadcrumbs"

### Development

For development with hot reload:

```bash
npm run dev
```

This will watch for changes and automatically rebuild the plugin.

## Configuration

Access the plugin settings through Obsidian Settings → Community Plugins → Smart Breadcrumbs.

### Root Note Name

- **Default**: `@@Index`
- The name of the note that serves as the root/home for all breadcrumb paths
- Do not include `[[]]` or `.md` extension

### Permanent Notes Folder

- **Default**: `Permanent Notes`
- Only notes within this folder will display breadcrumbs
- Only notes within this folder will be considered when building paths
- Leave empty to include all notes in the vault

### Parent Properties

- **Default**: `["parent"]`
- List of frontmatter properties to check for explicit parent relationships
- Enter one property name per line
- All configured properties are treated equally

Example frontmatter:

```yaml
---
parent: "[[Psychology]]"
---
```

Or with multiple parents:

```yaml
---
parent: ["[[Psychology]]", "[[Cognitive Science]]"]
up: "[[School Subjects]]"
---
```

### Breadcrumb Separator

- **Default**: `>`
- The string displayed between breadcrumb segments

## How It Works

### Path Determination Algorithm

1. **Parent Property Priority**: If a note has any configured parent properties in its frontmatter, only those explicit parents are considered as potential paths
2. **Link-Based Paths**: If no parent property exists, all incoming links from other notes are considered as potential paths
3. **Shortest Path**: Dijkstra's algorithm finds the shortest path to the root note
4. **Tie-Breaking**: When multiple paths have the same length, alphabetical order determines the primary path

### Display Rules

- **Root Note**: Displayed as a 🏠 emoji instead of the note name
- **Clickable Links**: Each breadcrumb segment (except the current note) is clickable
- **Truncation**: Long note names (>20 characters) are truncated from the middle with `...`
- **Alternative Paths**: When multiple equal-length paths exist, a "+N more paths" indicator appears with a dropdown

### Performance

- The navigation graph is built once when the plugin loads
- Graph updates incrementally when files change (with debouncing)
- Paths are cached for fast retrieval
- Initial graph building shows a progress indicator

## Edge Cases Handled

- **No Path Exists**: Notes without a path to root don't display breadcrumbs
- **Root Note**: The root note itself doesn't display breadcrumbs
- **Circular References**: The algorithm handles cycles in the graph
- **Deleted Root Note**: A warning is shown in settings
- **Multiple Parents**: All parent links are considered when finding paths

## File Structure

```
smart-breadcrumbs/
├── main.ts          # Main plugin logic and UI
├── graph.ts         # Navigation graph and Dijkstra's algorithm
├── settings.ts      # Settings interface and tab
├── manifest.json    # Plugin metadata
├── package.json     # Dependencies and scripts
├── tsconfig.json    # TypeScript configuration
└── esbuild.config.mjs # Build configuration
```

## API Usage

The plugin uses the following Obsidian APIs:

- `MetadataCache` for efficiently reading frontmatter and links
- `Vault` events for tracking file changes
- `Workspace` events for updating the UI when views change
- `MarkdownView` for injecting the breadcrumb display

## Troubleshooting

### Breadcrumbs not appearing

1. Ensure the note is within the configured "Permanent Notes" folder
2. Check that a path exists from the note to the root note
3. Verify the root note exists and is correctly named in settings
4. Try clicking "Rebuild Cache" in the settings

### Wrong path displayed

1. Check if explicit parent properties are set in the note's frontmatter
2. Verify the parent notes exist and are correctly linked
3. Remember that explicit parents take priority over incoming links

### Performance issues

1. The initial graph build may take time for large vaults
2. Try reducing the scope by specifying a smaller folder
3. Use explicit parent properties to reduce the search space

## License

MIT License

## Contributing

Contributions are welcome! Please feel free to submit issues and pull requests.

## TODO:

- [ ] Fix some duplicated logic, such as "Add edge from target to source (child to parent) if it doesn't already exist" which shows up twice
