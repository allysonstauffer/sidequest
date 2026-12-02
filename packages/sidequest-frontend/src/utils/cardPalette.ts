export type CardTone = "plum" | "lavender" | "gold";
type Color = readonly [number, number, number];

const palette: Record<CardTone, Color> = {
  plum: [80, 55, 94],
  lavender: [217, 198, 233],
  gold: [245, 211, 155]
};
const tones: CardTone[] = ["plum", "lavender", "gold"];

function lab([red, green, blue]: Color): Color {
  const [r, g, b] = [red, green, blue].map((value) => {
    const channel = value / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const convert = (value: number) =>
    value > 0.008856 ? Math.cbrt(value) : 7.787 * value + 16 / 116;
  const x = convert((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047);
  const y = convert(r * 0.2126 + g * 0.7152 + b * 0.0722);
  const z = convert((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function chooseCardTones(
  colors: readonly (Color | null)[],
  columns: number
): CardTone[] {
  const width = Math.max(1, Math.floor(columns));
  const result: CardTone[] = [];

  colors.forEach((color, index) => {
    const row = Math.floor(index / width);
    const excluded = new Set<CardTone>();
    if (index % width !== 0) excluded.add(result[index - 1]);
    if (index >= width) excluded.add(result[index - width]);
    const candidates = tones.filter((tone) => !excluded.has(tone));
    const preferred = tones[(index + row) % tones.length];

    if (!color) {
      result.push(candidates.includes(preferred) ? preferred : candidates[0]);
      return;
    }

    const [l, a, b] = lab(color);
    const distance = (tone: CardTone) => {
      const [pl, pa, pb] = lab(palette[tone]);
      return 0.35 * (l - pl) ** 2 + (a - pa) ** 2 + (b - pb) ** 2;
    };
    result.push(candidates.reduce((best, tone) =>
      distance(tone) < distance(best) ? tone : best
    ));
  });
  return result;
}
