import { useRef, useState, type FormEvent } from "react";
import { useAuth } from "../auth/useAuth";
import { supabase } from "../lib/supabase";
import { createHobbyCategoryId } from "../utils/communityValidation";
import type { HobbyCategory } from "./useHobbyCategories";
import {
  findExistingHobby,
  suggestHobbies,
  validateHobbyName
} from "./hobbySuggestions";

export default function HobbyCategoryForm({
  categories,
  ready,
  onUseExisting,
  onCreated,
  onReload
}: {
  categories: HobbyCategory[];
  ready: boolean;
  onUseExisting: (category: HobbyCategory) => void;
  onCreated: () => void;
  onReload: () => void;
}) {
  const { session } = useAuth();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const existing = findExistingHobby(name, categories);
  const suggestions = existing
    ? [existing]
    : suggestHobbies(name, categories);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !session || !ready) return;
    const validation = validateHobbyName(name);
    if (validation || suggestions.length > 0) {
      setError(
        validation ??
          "Choose an existing hobby below instead of adding a duplicate or misspelling."
      );
      return;
    }
    submitting.current = true;
    setSaving(true);
    setError("");
    try {
      const { error: createError } = await supabase
        .from("hobby_categories")
        .insert({
          id: createHobbyCategoryId(name),
          name: name.trim(),
          creator_id: session.user.id
        });
      if (createError?.code === "23505") {
        onReload();
        throw new Error(
          "This hobby already exists. Choose it from the updated hobby list."
        );
      }
      if (createError) throw new Error(createError.message);
      onCreated();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to create the hobby category. Please try again."
      );
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <form
      className="community-create-form"
      aria-label="Create a hobby category"
      aria-busy={saving}
      onSubmit={(event) => void submit(event)}>
      <label>
        <span>New hobby category name</span>
        <input
          name="category_name"
          maxLength={80}
          required
          value={name}
          disabled={saving}
          aria-describedby="hobby-category-help"
          onChange={(event) => {
            setName(event.target.value);
            setError("");
          }}
        />
      </label>
      <p id="hobby-category-help">
        Check the existing hobbies first to avoid duplicates and
        misspellings.
      </p>
      {suggestions.length > 0 && (
        <div
          className="hobby-category-suggestions"
          role="status">
          <p>
            {existing
              ? "This hobby already exists."
              : suggestions.length === 1
                ? `Did you mean ${suggestions[0].name}?`
                : "Did you mean one of these hobbies?"}
          </p>
          {suggestions.map((category) => (
            <button
              type="button"
              key={category.id}
              disabled={saving}
              onClick={() => onUseExisting(category)}>
              Use {category.name}
            </button>
          ))}
        </div>
      )}
      <button
        type="submit"
        disabled={
          saving || !ready || !session || suggestions.length > 0
        }>
        {saving ? "Creating…" : "Create hobby category"}
      </button>
      {!ready && (
        <p role="status">
          Wait for the hobby list to load before adding a
          category.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
