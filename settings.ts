import { App, PluginSettingTab, Setting, TextAreaComponent } from "obsidian";
import type SmartBreadcrumbsPlugin from "./main";

/**
 * Settings interface for Smart Breadcrumbs plugin
 */
export interface SmartBreadcrumbsSettings {
  /** The name of the root/index note (without [[]] or .md) */
  rootNoteName: string;
  /** The folder path to consider for breadcrumb paths */
  permanentNotesFolder: string;
  /** List of frontmatter properties to check for parent relationships */
  parentProperties: string[];
  /** The separator string between breadcrumb segments */
  breadcrumbSeparator: string;
}

/**
 * Default settings for the plugin
 */
export const DEFAULT_SETTINGS: SmartBreadcrumbsSettings = {
  rootNoteName: "@@Index",
  permanentNotesFolder: "Permanent Notes",
  parentProperties: ["parent"],
  breadcrumbSeparator: " > ",
};

/**
 * Settings tab for configuring Smart Breadcrumbs
 */
export class SmartBreadcrumbsSettingTab extends PluginSettingTab {
  plugin: SmartBreadcrumbsPlugin;

  constructor(app: App, plugin: SmartBreadcrumbsPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Smart Breadcrumbs Settings" });

    // Root Note Name setting
    new Setting(containerEl)
      .setName("Root Note Name")
      .setDesc(
        "The name of the root/index note that serves as the starting point for all breadcrumb paths. Do not include [[]] or .md extension."
      )
      .addText((text) =>
        text
          .setPlaceholder("@@Index")
          .setValue(this.plugin.settings.rootNoteName)
          .onChange(async (value) => {
            this.plugin.settings.rootNoteName = value.trim();
            await this.plugin.saveSettings();
          })
      );

    // Permanent Notes Folder setting
    new Setting(containerEl)
      .setName("Permanent Notes Folder")
      .setDesc(
        "The folder path to consider for breadcrumb paths. Notes outside this folder will not show breadcrumbs and won't appear in navigation paths."
      )
      .addText((text) =>
        text
          .setPlaceholder("Permanent Notes")
          .setValue(this.plugin.settings.permanentNotesFolder)
          .onChange(async (value) => {
            this.plugin.settings.permanentNotesFolder = value.trim();
            await this.plugin.saveSettings();
          })
      );

    // Parent Properties List setting
    new Setting(containerEl)
      .setName("Parent Properties")
      .setDesc(
        "List of frontmatter properties to check for parent relationships. Enter one property name per line. All properties are treated equally."
      )
      .addTextArea((text: TextAreaComponent) => {
        text
          .setPlaceholder("parent\nup")
          .setValue(this.plugin.settings.parentProperties.join("\n"))
          .onChange(async (value) => {
            // Split by newlines and filter out empty strings
            const properties = value
              .split("\n")
              .map((p) => p.trim())
              .filter((p) => p.length > 0);
            this.plugin.settings.parentProperties = properties;
            await this.plugin.saveSettings();
          });
        text.inputEl.rows = 4;
        text.inputEl.cols = 25;
      });

    // Breadcrumb Separator setting
    new Setting(containerEl)
      .setName("Breadcrumb Separator")
      .setDesc("The separator string displayed between breadcrumb segments.")
      .addText((text) =>
        text
          .setPlaceholder(" > ")
          .setValue(this.plugin.settings.breadcrumbSeparator)
          .onChange(async (value) => {
            this.plugin.settings.breadcrumbSeparator = value;
            await this.plugin.saveSettings();
          })
      );

    // Status section
    containerEl.createEl("h3", { text: "Status" });

    // Check if root note exists
    const rootNoteFile = this.app.metadataCache.getFirstLinkpathDest(
      this.plugin.settings.rootNoteName,
      ""
    );

    const statusEl = containerEl.createEl("div", { cls: "smart-breadcrumbs-status" });
    
    if (!rootNoteFile) {
      statusEl.createEl("p", {
        text: `⚠️ Warning: Root note "${this.plugin.settings.rootNoteName}" not found.`,
        cls: "smart-breadcrumbs-warning",
      });
    } else {
      statusEl.createEl("p", {
        text: `✓ Root note "${this.plugin.settings.rootNoteName}" found.`,
        cls: "smart-breadcrumbs-success",
      });
    }

    // Check if folder exists
    const folder = this.app.vault.getAbstractFileByPath(
      this.plugin.settings.permanentNotesFolder
    );

    if (!folder) {
      statusEl.createEl("p", {
        text: `⚠️ Warning: Folder "${this.plugin.settings.permanentNotesFolder}" not found.`,
        cls: "smart-breadcrumbs-warning",
      });
    } else {
      statusEl.createEl("p", {
        text: `✓ Folder "${this.plugin.settings.permanentNotesFolder}" found.`,
        cls: "smart-breadcrumbs-success",
      });
    }

    // Graph stats
    if (this.plugin.graph) {
      const stats = this.plugin.graph.getStats();
      statusEl.createEl("p", {
        text: `📊 Graph: ${stats.nodeCount} notes, ${stats.edgeCount} connections`,
      });
    }

    // Rebuild cache button
    new Setting(containerEl)
      .setName("Rebuild Cache")
      .setDesc("Manually rebuild the navigation graph cache.")
      .addButton((button) =>
        button.setButtonText("Rebuild").onClick(async () => {
          button.setDisabled(true);
          button.setButtonText("Rebuilding...");
          await this.plugin.rebuildGraph();
          button.setButtonText("Done!");
          setTimeout(() => {
            button.setButtonText("Rebuild");
            button.setDisabled(false);
            this.display(); // Refresh the settings tab
          }, 1000);
        })
      );
  }
}
