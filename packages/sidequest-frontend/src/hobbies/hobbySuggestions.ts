import { createHobbyCategoryId } from "../utils/communityValidation";

type NamedHobby = { id: string; name: string };

function normalize(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

// Optimal string alignment also treats swapped adjacent letters as one typo.
function editDistance(left: string, right: string): number {
  const rows = Array.from({ length: left.length + 1 }, (_, i) =>
    Array.from({ length: right.length + 1 }, (_, j) =>
      i === 0 ? j : j === 0 ? i : 0
    )
  );
  for (let i = 1; i <= left.length; i++) {
    for (let j = 1; j <= right.length; j++) {
      rows[i][j] = Math.min(
        rows[i - 1][j] + 1,
        rows[i][j - 1] + 1,
        rows[i - 1][j - 1] +
          Number(left[i - 1] !== right[j - 1])
      );
      if (
        i > 1 &&
        j > 1 &&
        left[i - 1] === right[j - 2] &&
        left[i - 2] === right[j - 1]
      ) {
        rows[i][j] = Math.min(
          rows[i][j],
          rows[i - 2][j - 2] + 1
        );
      }
    }
  }
  return rows[left.length][right.length];
}

export function findExistingHobby<T extends NamedHobby>(
  name: string,
  categories: readonly T[]
): T | undefined {
  const normalized = normalize(name);
  if (!normalized) return undefined;
  return categories.find(
    (category) =>
      normalize(category.name) === normalized ||
      normalize(category.id) === normalized
  );
}

export function suggestHobbies<T extends NamedHobby>(
  name: string,
  categories: readonly T[]
): T[] {
  const normalized = normalize(name);
  if (normalized.length < 3 || name.length > 80) return [];
  const maxDistance = normalized.length < 8 ? 1 : 2;
  return categories
    .map((category) => ({
      category,
      distance: Math.min(
        ...[category.name, category.id].map((value) => {
          const candidate = normalize(value);
          return Math.abs(
            candidate.length - normalized.length
          ) > maxDistance
            ? Infinity
            : editDistance(normalized, candidate);
        })
      )
    }))
    .filter(
      ({ distance }) =>
        distance <= maxDistance &&
        distance / normalized.length <= 0.25
    )
    .sort(
      (a, b) =>
        a.distance - b.distance ||
        a.category.name.localeCompare(b.category.name)
    )
    .slice(0, 3)
    .map(({ category }) => category);
}

export function validateHobbyName(name: string): string | null {
  if (
    !name.trim() ||
    name.trim().length > 80 ||
    !createHobbyCategoryId(name)
  ) {
    return "Enter a hobby name between 1 and 80 characters using letters or numbers.";
  }
  return null;
}
