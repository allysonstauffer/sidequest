// @vitest-environment node

import { describe, expect, test } from "vitest";
import { chooseCardTones } from "../../src/utils/cardPalette";

describe("card palette", () => {
  test("matches purple and gold images to their closest available colors", () => {
    expect(chooseCardTones([[65, 30, 85]], 1)).toEqual(["plum"]);
    expect(chooseCardTones([[210, 180, 230]], 1)).toEqual(["lavender"]);
    expect(chooseCardTones([[255, 210, 120]], 1)).toEqual(["gold"]);
    expect(chooseCardTones([[255, 210, 120], [255, 210, 120]], 2))
      .toEqual(["gold", "lavender"]);
  });

  test("keeps neighboring cards different across rows and column counts", () => {
    for (const columns of [1, 2, 3, 4, 5]) {
      const colors = Array.from({ length: 20 }, (_, index) =>
        index % 2 === 0 ? [245, 211, 155] as const : null
      );
      const result = chooseCardTones(colors, columns);
      result.forEach((tone, index) => {
        if (index % columns !== 0) expect(tone).not.toBe(result[index - 1]);
        if (index >= columns) expect(tone).not.toBe(result[index - columns]);
      });
    }
  });
});
