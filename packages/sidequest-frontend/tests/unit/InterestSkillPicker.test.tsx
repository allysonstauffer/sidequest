// @vitest-environment jsdom

import { useState } from "react";
import { afterEach, expect, test } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen
} from "@testing-library/react";
import InterestSkillPicker from "../../src/components/InterestSkillPicker";
import type { HobbySelection } from "../../src/preferences/model";

afterEach(cleanup);

const categories = [
  { id: "hiking", name: "Hiking", keywords: [] },
  {
    id: "urban-sketching",
    name: "Urban Sketching",
    keywords: []
  },
  { id: "cooking", name: "Cooking", keywords: [] },
  { id: "gardening", name: "Gardening", keywords: [] }
];

function Picker({
  initial = {}
}: {
  initial?: HobbySelection;
}) {
  const [value, setValue] = useState(initial);
  return (
    <InterestSkillPicker
      categories={categories}
      value={value}
      onChange={setValue}
    />
  );
}

test("a typo suggestion lets the user add the canonical hobby", () => {
  render(<Picker />);
  fireEvent.change(
    screen.getByRole("searchbox", { name: "Find a hobby" }),
    { target: { value: "hikinh" } }
  );
  expect(
    screen.queryByRole("button", { name: "Add Hiking" })
  ).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "Search for Hiking" })
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Add Hiking" })
  );
  expect(
    screen.getByRole("combobox", {
      name: "Your level in Hiking"
    })
  ).toHaveProperty("value", "Beginner");
  expect(screen.queryByText("hikinh")).toBeNull();
});

test("corrections include custom catalogue entries and retain the selection limit", () => {
  render(
    <Picker
      initial={{
        hiking: "Beginner",
        cooking: "Beginner",
        gardening: "Beginner"
      }}
    />
  );
  fireEvent.change(
    screen.getByRole("searchbox", { name: "Find a hobby" }),
    { target: { value: "urban sketchnig" } }
  );
  fireEvent.click(
    screen.getByRole("button", {
      name: "Search for Urban Sketching"
    })
  );
  expect(
    screen.getByRole("button", { name: "Add Urban Sketching" })
  ).toHaveProperty("disabled", true);
});
