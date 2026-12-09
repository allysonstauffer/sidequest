// @vitest-environment node

import { describe, expect, test } from "vitest";
import {
  createHobbyCategoryId,
  validateCommunityDraft
} from "../../src/utils/communityValidation";

const draft = {
  name: "Weekend Sketchers",
  description: "A group for drawing together.",
  hobby: "drawing"
};
const categoryIds = ["drawing", "gardening"];

describe("unit: validateCommunityDraft", () => {
  test.each(["", " \t\n "])(
    "rejects a blank community name (%j)",
    (name) => {
      expect(
        validateCommunityDraft({ ...draft, name }, categoryIds)
      ).toBe("Community name must be 1 to 100 characters.");
    }
  );

  test("allows an empty optional description", () => {
    expect(
      validateCommunityDraft(
        { ...draft, description: "" },
        categoryIds
      )
    ).toBeNull();
  });

  test("accepts a 100-character trimmed name but rejects 101 characters", () => {
    expect(
      validateCommunityDraft(
        { ...draft, name: `  ${"a".repeat(100)}  ` },
        categoryIds
      )
    ).toBeNull();

    expect(
      validateCommunityDraft(
        { ...draft, name: "a".repeat(101) },
        categoryIds
      )
    ).toBe("Community name must be 1 to 100 characters.");
  });

  test("accepts a 1000-character description but rejects 1001 characters", () => {
    expect(
      validateCommunityDraft(
        { ...draft, description: "a".repeat(1000) },
        categoryIds
      )
    ).toBeNull();

    expect(
      validateCommunityDraft(
        { ...draft, description: "a".repeat(1001) },
        categoryIds
      )
    ).toBe("Description must be 1000 characters or fewer.");
  });

  test("uses the available category IDs rather than a fixed hobby list", () => {
    const customDraft = { ...draft, hobby: "urban-sketching" };

    expect(
      validateCommunityDraft(customDraft, ["urban-sketching"])
    ).toBeNull();

    expect(
      validateCommunityDraft(customDraft, categoryIds)
    ).toBe("Choose an available hobby category.");
  });
});

describe("unit: createHobbyCategoryId", () => {
  test.each([
    ["Rock Climbing!", "rock-climbing"],
    ["  Rock   &   Climbing  ", "rock-climbing"],
    ["Café Créatif", "cafe-creatif"],
    ["---Photography---", "photography"],
    ["", ""],
    [" !@#$ ", ""]
  ])("normalizes %j to %j", (name, expected) => {
    expect(createHobbyCategoryId(name)).toBe(expected);
  });

  test("keeps an ID of exactly 60 characters and truncates longer names", () => {
    expect(createHobbyCategoryId("a".repeat(60))).toBe(
      "a".repeat(60)
    );
    expect(createHobbyCategoryId("a".repeat(61))).toBe(
      "a".repeat(60)
    );
  });

  test("removes a separator left at the truncation boundary", () => {
    expect(
      createHobbyCategoryId(`${"a".repeat(59)} climbing`)
    ).toBe("a".repeat(59));
  });
});
