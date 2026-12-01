import { describe, expect, it } from "vitest";
import { DESK_THEME_KEY, deskThemeScript, parseDeskTheme } from "./desk-theme";

/** Runs the inline script against a stand-in document and returns what it set. */
function run(classes: string[], getItem: () => string | null) {
  const added: string[] = [];
  const attrs: Record<string, string> = {};
  const root = {
    classList: { add: (...names: string[]) => added.push(...names) },
    setAttribute: (name: string, value: string) => {
      attrs[name] = value;
    },
  };
  new Function("document", "localStorage", deskThemeScript(classes))({ documentElement: root }, { getItem });
  return { added, theme: attrs["data-theme"] };
}

describe("parseDeskTheme", () => {
  it("is light unless dark was chosen", () => {
    expect(parseDeskTheme(null)).toBe("light");
    expect(parseDeskTheme(undefined)).toBe("light");
    expect(parseDeskTheme("system")).toBe("light");
    expect(parseDeskTheme("dark")).toBe("dark");
  });
});

describe("deskThemeScript", () => {
  it("puts the classes and the saved theme on the root", () => {
    let asked: string | null = null;
    const out = run(["desk", "font-desk"], ((key: string) => {
      asked = key;
      return "dark";
    }) as () => string | null);
    expect(out).toEqual({ added: ["desk", "font-desk"], theme: "dark" });
    expect(asked).toBe(DESK_THEME_KEY);
  });

  it("agrees with parseDeskTheme on anything else, and when storage is blocked", () => {
    expect(run(["desk"], () => null).theme).toBe(parseDeskTheme(null));
    expect(run(["desk"], () => "system").theme).toBe(parseDeskTheme("system"));
    const blocked = run(["desk"], () => {
      throw new Error("SecurityError");
    });
    expect(blocked).toEqual({ added: ["desk"], theme: "light" });
  });
});
