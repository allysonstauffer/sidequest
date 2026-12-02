// @vitest-environment node

import { describe, expect, test, vi } from "vitest";
import { createSupabasePreferenceService } from "../../src/preferences/supabasePreferenceService";

vi.mock("../../src/lib/supabase", () => ({ supabase: {} }));

const preference = {
  hobby: "gardening",
  experience_level: "Beginner"
};

function setup() {
  const loadProfile = vi.fn().mockResolvedValue({
    data: { onboarding_completed_at: null },
    error: null
  });
  const loadHobbies = vi
    .fn()
    .mockResolvedValue({ data: [preference], error: null });
  const profileQuery = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: loadProfile
  };
  const hobbiesQuery = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: loadHobbies
  };
  const from = vi.fn((table: string) => {
    if (table === "profiles") return profileQuery;
    if (table === "user_hobbies") return hobbiesQuery;
    throw new Error(`Unexpected table: ${table}`);
  });
  const rpc = vi.fn();
  const client = { from, rpc } as unknown as Parameters<
    typeof createSupabasePreferenceService
  >[0];

  return {
    service: createSupabasePreferenceService(client),
    loadProfile,
    loadHobbies,
    profileQuery,
    hobbiesQuery,
    from,
    rpc
  };
}

describe("unit: preference onboarding completion", () => {
  test.each([
    { timestamp: null, rows: [], complete: false },
    { timestamp: null, rows: [preference], complete: true },
    {
      timestamp: "2026-01-01T00:00:00Z",
      rows: [],
      complete: true
    },
    {
      timestamp: "2026-01-01T00:00:00Z",
      rows: [preference],
      complete: true
    }
  ])(
    "timestamp=$timestamp and saved interests=$rows produce complete=$complete",
    async ({ timestamp, rows, complete }) => {
      const {
        service,
        loadProfile,
        loadHobbies,
        profileQuery,
        hobbiesQuery,
        rpc
      } = setup();
      loadProfile.mockResolvedValue({
        data: { onboarding_completed_at: timestamp },
        error: null
      });
      loadHobbies.mockResolvedValue({
        data: rows,
        error: null
      });

      await expect(service.load("user-1")).resolves.toEqual({
        complete,
        preferences: rows
      });
      expect(profileQuery.eq).toHaveBeenCalledWith(
        "id",
        "user-1"
      );
      expect(hobbiesQuery.eq).toHaveBeenCalledWith(
        "user_id",
        "user-1"
      );
      expect(rpc).not.toHaveBeenCalled();
    }
  );

  test.each(["profile", "hobbies"] as const)(
    "a %s database error cannot report completed onboarding",
    async (source) => {
      const { service, loadProfile, loadHobbies } = setup();
      const load =
        source === "profile" ? loadProfile : loadHobbies;
      load.mockResolvedValue({
        data: null,
        error: { message: "Database unavailable" }
      });

      await expect(service.load("user-1")).rejects.toThrow(
        "Unable to load your interests. Please try again."
      );
    }
  );

  test.each(["profile", "hobbies"] as const)(
    "a rejected %s request cannot report completed onboarding",
    async (source) => {
      const { service, loadProfile, loadHobbies } = setup();
      const load =
        source === "profile" ? loadProfile : loadHobbies;
      load.mockRejectedValue(new TypeError("Failed to fetch"));

      await expect(service.load("user-1")).rejects.toThrow(
        "Unable to load your interests. Please try again."
      );
    }
  );

  test("malformed saved interests cannot mark onboarding complete", async () => {
    const { service, loadHobbies } = setup();
    loadHobbies.mockResolvedValue({
      data: [{ ...preference, experience_level: "Master" }],
      error: null
    });

    await expect(service.load("user-1")).rejects.toThrow(
      "Some saved interests use unsupported values."
    );
  });

  test("duplicate saved interests cannot mark onboarding complete", async () => {
    const { service, loadHobbies } = setup();
    loadHobbies.mockResolvedValue({
      data: [preference, preference],
      error: null
    });

    await expect(service.load("user-1")).rejects.toThrow(
      "Your saved interests contain duplicates."
    );
  });

  test("loading without a user ID is rejected before any database request", async () => {
    const { service, from } = setup();

    await expect(service.load("")).rejects.toThrow(
      "Sign in to load your interests."
    );
    expect(from).not.toHaveBeenCalled();
  });
});
