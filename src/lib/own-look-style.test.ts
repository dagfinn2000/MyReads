import { describe, expect, it } from "vitest";
import { contrast, hexOklch } from "@/lib/colour";
import { ownAccentShades, ownLookStyle, OWN_LOOK_PROPERTIES, photoTones, wallpaperVeils } from "@/lib/own-look-style";
import { DEFAULT_WALLPAPER } from "@/lib/preferences";

const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

describe("ownAccentShades", () => {
  it("keeps any colour readable in light and dark themes", () => {
    // A fixed spread of colours, every hue and lightness.
    for (let i = 0; i < 400; i++) {
      const colour = hex((i * 2654435761) % 0x1000000);
      const { light, dark } = ownAccentShades(colour);
      expect(contrast(light, "#ffffff"), `${colour} in light`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(dark, "#111111"), `${colour} in dark`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("leaves a colour that already reads well as it is, and keeps its hue", () => {
    expect(ownAccentShades("#1d4ed8").light).toBe("#1d4ed8");
    expect(ownAccentShades("#fbbf24").dark).toBe("#fbbf24");
    const { light } = ownAccentShades("#fbbf24");
    expect(Math.abs(hexOklch(light)[2] - hexOklch("#fbbf24")[2])).toBeLessThan(8);
  });
});

describe("ownLookStyle", () => {
  it("writes nothing for a reader with neither", () => {
    expect(ownLookStyle({ ownAccent: "", wallpaper: DEFAULT_WALLPAPER })).toEqual({});
  });

  it("writes the accent shades and the photo's settings", () => {
    const url = "/api/covers/upload-0b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d.jpg";
    const style = ownLookStyle({
      ownAccent: "#1d4ed8",
      wallpaper: { url, blur: 0, dim: 0, position: "bottom", low: 255, high: 0 },
    });
    expect(style).toEqual({
      "--own-accent-light": "#1d4ed8",
      "--own-accent-dark": ownAccentShades("#1d4ed8").dark,
      "--wallpaper": `url("${url}")`,
      "--wallpaper-blur": "0px",
      "--wallpaper-veil-light": "0.0%",
      "--wallpaper-veil-dark": "0.0%",
      "--wallpaper-position": "center bottom",
    });
    expect(Object.keys(style).every((k) => OWN_LOOK_PROPERTIES.includes(k))).toBe(true);
    expect(ownLookStyle({ ownAccent: "", wallpaper: { ...DEFAULT_WALLPAPER, url } })["--wallpaper-position"]).toBe("center");
  });
});

describe("wallpaperVeils", () => {
  // The page tone over the photo's darkest (lightest) part, 0-1.
  const over = (veil: number, page: number, photo: number) => veil * page + (1 - veil) * photo;

  it("veils any photo enough for text to read, in light and dark", () => {
    for (let low = 0; low <= 255; low += 15) {
      for (let high = low; high <= 255; high += 15) {
        const { light, dark } = wallpaperVeils({ dim: 0, low, high });
        expect(over(light, 0.94, low / 255), `light ${low}`).toBeGreaterThanOrEqual(0.665 - 1e-9);
        expect(over(dark, 0.12, high / 255), `dark ${high}`).toBeLessThanOrEqual(0.32 + 1e-9);
      }
    }
  });

  it("veils a photo only as much as it needs, then by the reader's amount of the rest", () => {
    expect(wallpaperVeils({ dim: 0, low: 0, high: 255 }).light).toBeGreaterThan(wallpaperVeils({ dim: 0, low: 120, high: 255 }).light);
    expect(wallpaperVeils({ dim: 0, low: 200, high: 220 }).light).toBe(0);
    expect(wallpaperVeils({ dim: 0, low: 30, high: 60 }).dark).toBe(0);
    const some = wallpaperVeils({ dim: 50, low: 0, high: 255 });
    const none = wallpaperVeils({ dim: 0, low: 0, high: 255 });
    expect(some.light).toBeCloseTo(none.light + (1 - none.light) / 2, 6);
    expect(wallpaperVeils({ dim: 90, low: 0, high: 255 }).dark).toBeGreaterThan(0.95);
  });
});

describe("photoTones", () => {
  it("finds the darkest and lightest tones, past a few stray pixels", () => {
    const px = (n: number, rgb: [number, number, number]) => Array.from({ length: n }, () => [...rgb, 255]).flat();
    const data = new Uint8ClampedArray([...px(1, [0, 0, 0]), ...px(98, [128, 128, 128]), ...px(1, [255, 255, 255])]);
    expect(photoTones(data)).toEqual({ low: 128, high: 128 });
    expect(photoTones(new Uint8ClampedArray([...px(50, [0, 0, 0]), ...px(50, [255, 255, 255])]))).toEqual({ low: 0, high: 255 });
    // Green looks lighter than blue of the same strength.
    expect(photoTones(new Uint8ClampedArray(px(4, [0, 200, 0]))).low).toBeGreaterThan(photoTones(new Uint8ClampedArray(px(4, [0, 0, 200]))).low);
    expect(photoTones(new Uint8ClampedArray())).toEqual({ low: 0, high: 255 });
  });
});
