import { describe, test, expect } from "bun:test";
import { DEFAULT_SETTINGS, SmartBreadcrumbsSettings } from "../settings";

describe("Settings", () => {
  describe("Default Settings", () => {
    test("has correct default root note name", () => {
      expect(DEFAULT_SETTINGS.rootNoteName).toBe("@@Index");
    });

    test("has correct default permanent notes folder", () => {
      expect(DEFAULT_SETTINGS.permanentNotesFolder).toBe("Permanent Notes");
    });

    test("has correct default parent properties", () => {
      expect(DEFAULT_SETTINGS.parentProperties).toEqual(["parent"]);
      expect(DEFAULT_SETTINGS.parentProperties).toHaveLength(1);
    });

    test("has correct default breadcrumb separator", () => {
      expect(DEFAULT_SETTINGS.breadcrumbSeparator).toBe(" > ");
    });

    test("all required settings are defined", () => {
      expect(DEFAULT_SETTINGS.rootNoteName).toBeDefined();
      expect(DEFAULT_SETTINGS.permanentNotesFolder).toBeDefined();
      expect(DEFAULT_SETTINGS.parentProperties).toBeDefined();
      expect(DEFAULT_SETTINGS.breadcrumbSeparator).toBeDefined();
    });
  });

  describe("Settings Validation", () => {
    test("root note name should be a string", () => {
      expect(typeof DEFAULT_SETTINGS.rootNoteName).toBe("string");
    });

    test("parent properties should be an array", () => {
      expect(Array.isArray(DEFAULT_SETTINGS.parentProperties)).toBe(true);
    });

    test("parent properties should contain strings", () => {
      DEFAULT_SETTINGS.parentProperties.forEach((prop) => {
        expect(typeof prop).toBe("string");
      });
    });

    test("breadcrumb separator should be a non-empty string", () => {
      expect(typeof DEFAULT_SETTINGS.breadcrumbSeparator).toBe("string");
      expect(DEFAULT_SETTINGS.breadcrumbSeparator.length).toBeGreaterThan(0);
    });
  });

  describe("Settings Interface", () => {
    test("custom settings object conforms to interface", () => {
      const customSettings: SmartBreadcrumbsSettings = {
        rootNoteName: "Home",
        permanentNotesFolder: "Notes",
        parentProperties: ["parent", "up", "super"],
        breadcrumbSeparator: " / ",
      };

      expect(customSettings.rootNoteName).toBe("Home");
      expect(customSettings.permanentNotesFolder).toBe("Notes");
      expect(customSettings.parentProperties).toHaveLength(3);
      expect(customSettings.breadcrumbSeparator).toBe(" / ");
    });

    test("settings can have empty permanent notes folder", () => {
      const settings: SmartBreadcrumbsSettings = {
        ...DEFAULT_SETTINGS,
        permanentNotesFolder: "",
      };

      expect(settings.permanentNotesFolder).toBe("");
    });

    test("settings can have multiple parent properties", () => {
      const settings: SmartBreadcrumbsSettings = {
        ...DEFAULT_SETTINGS,
        parentProperties: ["parent", "up", "super", "broader"],
      };

      expect(settings.parentProperties).toHaveLength(4);
      expect(settings.parentProperties).toContain("parent");
      expect(settings.parentProperties).toContain("up");
    });

    test("settings can have custom separator", () => {
      const separators = [" > ", " / ", " → ", " | ", " >> "];

      separators.forEach((sep) => {
        const settings: SmartBreadcrumbsSettings = {
          ...DEFAULT_SETTINGS,
          breadcrumbSeparator: sep,
        };
        expect(settings.breadcrumbSeparator).toBe(sep);
      });
    });
  });
});
