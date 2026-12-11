import type { Locator } from "@playwright/test";

/** Resolve alpha through ancestor surfaces; include faded text and placeholders. */
export async function contrastOf(locator: Locator, pseudo?: string, property: "color" | "borderTopColor" | "outlineColor" = "color") {
  return locator.evaluate((element, { pseudo, property }) => {
    const rgba = (value: string) => {
      const parts = value.match(/[\d.]+/g)?.map(Number) ?? [];
      return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
    };
    const over = (front: number[], back: number[]) => front.slice(0, 3).map((v, i) => v * front[3] + back[i] * (1 - front[3])).concat(1);
    const luminance = (color: number[]) => color.slice(0, 3).map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const ancestors = [];
    for (let node: Element | null = element; node; node = node.parentElement) ancestors.unshift(node);
    let backgrounds = [[255, 255, 255, 1]];
    let opacity = 1;
    for (const node of ancestors) {
      const style = getComputedStyle(node);
      backgrounds = backgrounds.map(background => over(rgba(style.backgroundColor), background));
      if (style.backgroundImage.startsWith("linear-gradient")) {
        const stops = style.backgroundImage.match(/rgba?\([^)]+\)/g) ?? [];
        if (stops.length) backgrounds = backgrounds.flatMap(background => stops.map(stop => over(rgba(stop), background)));
      }
      opacity *= Number(style.opacity);
    }
    const style = getComputedStyle(element, pseudo);
    const foreground = rgba(style[property]);
    foreground[3] *= opacity * (pseudo ? Number(style.opacity) : 1);
    const results = backgrounds.map(background => {
      const painted = over(foreground, background);
      const [high, low] = [luminance(painted), luminance(background)].sort((a, b) => b - a);
      return { ratio: (high + 0.05) / (low + 0.05), foreground: style[property], background, opacity };
    });
    return results.sort((a, b) => a.ratio - b.ratio)[0];
  }, { pseudo, property });
}

export async function contrastFailures(root: Locator) {
  const failures = [];
  for (const element of await root.locator('*:not([data-admin-theme="light"], [data-admin-theme="light"] *)').filter({ visible: true }).all()) {
    const text = await element.evaluate(el => [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent?.trim()).join('').trim());
    if (!text || /^[^\p{L}\p{N}]+$/u.test(text)) continue;
    const result = await contrastOf(element);
    if (result.opacity > 0 && result.ratio < 4.5) failures.push({ text: text.slice(0,65), ...result });
  }
  return failures;
}
