/**
 * Test setup file - runs before all tests
 * Mocks the Obsidian API since it's not available in the test environment
 */

import { mock } from "bun:test";

// Mock the obsidian module
mock.module("obsidian", () => ({
  App: class App {},
  Plugin: class Plugin {
    app: any;
    manifest: any;
    constructor(app: any, manifest: any) {
      this.app = app;
      this.manifest = manifest;
    }
    async loadData() {
      return {};
    }
    async saveData() {}
    addSettingTab() {}
    registerEvent() {}
    registerDomEvent() {}
    registerInterval() {
      return 0;
    }
  },
  TFile: class TFile {
    path: string;
    basename: string;
    extension = "md";
    parent: any = null;
    constructor(path: string) {
      this.path = path;
      const parts = path.split("/");
      const filename = parts[parts.length - 1];
      this.basename = filename.replace(/\.md$/i, "");
      if (parts.length > 1) {
        this.parent = { path: parts.slice(0, -1).join("/") };
      }
    }
  },
  TFolder: class TFolder {
    path: string;
    name: string;
    constructor(path: string) {
      this.path = path;
      const parts = path.split("/");
      this.name = parts[parts.length - 1];
    }
  },
  MarkdownView: class MarkdownView {
    file: any = null;
    containerEl = {
      querySelector: () => null,
    };
  },
  WorkspaceLeaf: class WorkspaceLeaf {
    view: any;
  },
  Notice: class Notice {
    constructor(message: string, duration?: number) {}
    setMessage() {}
    hide() {}
  },
  PluginSettingTab: class PluginSettingTab {
    app: any;
    plugin: any;
    containerEl = {
      empty: () => {},
      createEl: () => ({}),
    };
    constructor(app: any, plugin: any) {
      this.app = app;
      this.plugin = plugin;
    }
    display() {}
    hide() {}
  },
  Setting: class Setting {
    constructor(containerEl: any) {}
    setName() {
      return this;
    }
    setDesc() {
      return this;
    }
    addText(callback: any) {
      const textComponent = {
        setPlaceholder: () => textComponent,
        setValue: () => textComponent,
        onChange: () => textComponent,
      };
      callback(textComponent);
      return this;
    }
    addTextArea(callback: any) {
      const textAreaComponent = {
        setPlaceholder: () => textAreaComponent,
        setValue: () => textAreaComponent,
        onChange: () => textAreaComponent,
        inputEl: { rows: 4, cols: 25 },
      };
      callback(textAreaComponent);
      return this;
    }
    addButton(callback: any) {
      const buttonComponent = {
        setButtonText: () => buttonComponent,
        setDisabled: () => buttonComponent,
        onClick: () => buttonComponent,
      };
      callback(buttonComponent);
      return this;
    }
  },
  TextAreaComponent: class TextAreaComponent {
    inputEl = { rows: 0, cols: 0 };
    setPlaceholder() {
      return this;
    }
    setValue() {
      return this;
    }
    onChange() {
      return this;
    }
  },
  debounce: <T extends any[]>(
    callback: (...args: T) => void,
    delay: number,
    resetTimer?: boolean
  ) => {
    return callback; // Simplified for testing
  },
}));
