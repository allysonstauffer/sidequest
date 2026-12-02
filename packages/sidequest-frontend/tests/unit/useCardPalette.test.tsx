// @vitest-environment jsdom

import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useCardPalette } from "../../src/components/useCardPalette";

function Grid({ items }: { items: string[] }) {
  const ref = useCardPalette(items);
  return (
    <div ref={ref}>
      {items.map((item, index) => (
        <div key={item} data-testid={item} data-index={index} />
      ))}
    </div>
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

test("recolors a grid when its column count or item order changes", () => {
  let columns = 2;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      const index = Number(this.dataset.index ?? 0);
      return new DOMRect(index % columns * 100, Math.floor(index / columns) * 100, 100, 100);
    });

  const { rerender } = render(<Grid items={["a", "b", "c"]} />);
  expect(screen.getByTestId("b").dataset.cardTone).not.toBe(screen.getByTestId("a").dataset.cardTone);
  expect(screen.getByTestId("c").dataset.cardTone).not.toBe(screen.getByTestId("a").dataset.cardTone);

  columns = 3;
  act(() => window.dispatchEvent(new Event("resize")));
  expect(new Set(["a", "b", "c"].map((id) => screen.getByTestId(id).dataset.cardTone)).size).toBe(3);

  rerender(<Grid items={["c", "a", "b"]} />);
  expect(screen.getByTestId("a").dataset.cardTone).not.toBe(screen.getByTestId("c").dataset.cardTone);
});
