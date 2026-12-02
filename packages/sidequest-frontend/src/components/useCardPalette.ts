import { useEffect, useState } from "react";
import { chooseCardTones } from "../utils/cardPalette";
import "./CardPalette.css";

type Color = readonly [number, number, number];
const colorCache = new Map<string, Promise<Color | null>>();

function imageColor(url: string): Promise<Color | null> {
  const cached = colorCache.get(url);
  if (cached) return cached;

  const pending = new Promise<Color | null>((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 24;
        canvas.height = 24;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Canvas is unavailable");
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        let red = 0;
        let green = 0;
        let blue = 0;
        let count = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          const opacity = pixels[i + 3] / 255;
          red += pixels[i] * opacity;
          green += pixels[i + 1] * opacity;
          blue += pixels[i + 2] * opacity;
          count += opacity;
        }
        resolve(count ? [red / count, green / count, blue / count] : null);
      } catch (error) {
        console.warn("Unable to match a card color to its image.", error);
        resolve(null);
      }
    };
    image.onerror = () => {
      console.warn("Unable to load an image for card color matching.");
      resolve(null);
    };
    image.src = url;
  });
  colorCache.set(url, pending);
  void pending.then((color) => {
    if (!color) colorCache.delete(url);
  });
  return pending;
}

export function useCardPalette(keys: readonly string[]) {
  const [grid, setGrid] = useState<HTMLElement | null>(null);
  const signature = JSON.stringify(keys);

  useEffect(() => {
    if (!grid) return;
    let active = true;
    const cards = Array.from(grid.children).filter(
      (child): child is HTMLElement => child instanceof HTMLElement
    );
    const colors: (Color | null)[] = cards.map(() => null);

    function update() {
      if (!active || cards.length === 0) return;
      const firstTop = cards[0].getBoundingClientRect().top;
      const columns = cards.filter(
        (card) => Math.abs(card.getBoundingClientRect().top - firstTop) < 1
      ).length;
      const selected = chooseCardTones(colors, columns);
      cards.forEach((card, index) => {
        card.dataset.cardTone = selected[index];
      });
    }

    update();
    const observer = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(update);
    observer?.observe(grid);
    window.addEventListener("resize", update);
    const imageListeners: (() => void)[] = [];
    cards.forEach((card, index) => {
      const image = card.querySelector<HTMLImageElement>(":scope > img");
      if (!image?.src) return;
      const matchImage = () => {
        void imageColor(image.src).then((color) => {
          if (!active) return;
          colors[index] = color;
          update();
        });
      };
      if (image.complete && image.naturalWidth > 0) {
        matchImage();
      } else {
        image.addEventListener("load", matchImage);
        imageListeners.push(() => image.removeEventListener("load", matchImage));
      }
    });

    return () => {
      active = false;
      observer?.disconnect();
      window.removeEventListener("resize", update);
      imageListeners.forEach((remove) => remove());
    };
  }, [grid, signature]);

  return setGrid;
}
