export function getReturnPath(state: unknown): string {
  if (
    state &&
    typeof state === "object" &&
    "from" in state &&
    typeof state.from === "string" &&
    state.from.startsWith("/") &&
    !state.from.startsWith("//") &&
    !state.from.includes("\\") &&
    !Array.from(state.from).some((character) => character.charCodeAt(0) < 32) &&
    !/^\/login(?:\/|$)/i.test(new URL(state.from, "https://sidequest.invalid").pathname)
  ) {
    return state.from;
  }
  return "/feed";
}
