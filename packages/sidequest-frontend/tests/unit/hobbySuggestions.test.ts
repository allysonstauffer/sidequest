import { expect, test } from "vitest";
import {
  findExistingHobby,
  suggestHobbies,
  validateHobbyName
} from "../../src/hobbies/hobbySuggestions";
import { HOBBIES } from "../../src/preferences/hobbyCatalogue";

const categories = HOBBIES.map((hobby) => ({
  id: hobby.id,
  name: hobby.label
}));

test.each(["hikinh", "hking", "hkiing", "hikking"])(
  "suggests the canonical Hiking category for %s",
  (name) => {
    expect(suggestHobbies(name, categories)[0]?.id).toBe(
      "hiking"
    );
  }
);

test("finds duplicates despite case, spacing, accents, and punctuation", () => {
  expect(findExistingHobby("  HIKING!  ", categories)?.id).toBe(
    "hiking"
  );
  expect(
    findExistingHobby("cafe crafting", [
      { id: "cafe-crafting", name: "Café Crafting" }
    ])?.id
  ).toBe("cafe-crafting");
  expect(
    findExistingHobby("rockclimbing", categories)?.id
  ).toBe("rock-climbing");
});

test("does not suggest unrelated hobbies or fuzzy-match very short inputs", () => {
  expect(suggestHobbies("xy", categories)).toEqual([]);
  expect(
    suggestHobbies("volcanic glass sculpture", categories)
  ).toEqual([]);
  expect(suggestHobbies("a".repeat(81), categories)).toEqual(
    []
  );
  expect(findExistingHobby("!!!", categories)).toBeUndefined();
});

test("includes dynamic categories and preserves distinct longer names", () => {
  const custom = [
    { id: "urban-sketching", name: "Urban Sketching" }
  ];
  expect(suggestHobbies("urban sketchnig", custom)).toEqual(
    custom
  );
  expect(
    findExistingHobby("Urban Sketching Club", custom)
  ).toBeUndefined();
});

test("validates names before submission", () => {
  for (const name of ["", "   ", "!!!", "a".repeat(81)])
    expect(validateHobbyName(name)).not.toBeNull();
  expect(validateHobbyName("Café Crafting")).toBeNull();
});
