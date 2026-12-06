import { useEffect, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { supabase } from "../lib/supabase";
import {
  addChatParticipants,
  chatMemberLabel,
  MAX_CHAT_NAME_LENGTH,
  removeChatParticipant,
  renameChatRoom,
  type ChatContact,
  type ChatRoom
} from "./chatRooms";

type Props = {
  room: ChatRoom;
  userId: string;
  knownContacts: ChatContact[];
  onContactsDiscovered: (contacts: ChatContact[]) => void;
  onUpdated: (options?: {
    leftRoom?: boolean;
  }) => Promise<void>;
  onClose: () => void;
};

export default function EditChatPanel({
  room,
  userId,
  knownContacts,
  onContactsDiscovered,
  onUpdated,
  onClose
}: Props) {
  const [nameDraft, setNameDraft] = useState(room.name ?? "");
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<
    ChatContact[]
  >([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(
    null
  );
  const [selectedToAdd, setSelectedToAdd] = useState<string[]>(
    []
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      const { data, error: rpcError } = await supabase.rpc(
        "search_chat_users",
        { p_query: trimmed }
      );
      if (!active) return;
      setSearching(false);
      setSearchError(rpcError?.message ?? null);
      if (!rpcError) {
        const results = (data ?? []) as ChatContact[];
        setSearchResults(results);
        onContactsDiscovered(results);
      }
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, onContactsDiscovered]);

  async function handleRename(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await renameChatRoom(supabase, {
        roomId: room.id,
        userId,
        name: nameDraft
      });
      await onUpdated();
      setNotice("Chat name updated.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not update the chat name."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleAddPeople() {
    if (busy || selectedToAdd.length === 0) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await addChatParticipants(supabase, {
        roomId: room.id,
        userId,
        memberIds: selectedToAdd
      });
      setSelectedToAdd([]);
      setQuery("");
      setSearchResults([]);
      await onUpdated();
      setNotice("People added to chat.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not add people to this chat."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveParticipant(targetUserId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await removeChatParticipant(supabase, {
        roomId: room.id,
        userId,
        targetUserId
      });
      setSelectedToAdd((current) =>
        current.filter((id) => id !== targetUserId)
      );
      await onUpdated({ leftRoom: targetUserId === userId });
      if (targetUserId !== userId) {
        setNotice("Participant removed from chat.");
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not remove this person from the chat."
      );
    } finally {
      setBusy(false);
    }
  }

  function participantDisplayName(participantId: string) {
    const known = knownContacts.find(
      (contact) => contact.id === participantId
    )?.username;
    if (participantId === userId) {
      return known ? `${known} (you)` : "You";
    }
    return (
      known ?? chatMemberLabel(participantId, knownContacts)
    );
  }

  const trimmedName = nameDraft.trim();
  const currentName = (room.name ?? "").trim();

  return (
    <section className="dm-edit-panel" aria-label="Edit chat">
      <div className="dm-edit-panel-header">
        <h4>Edit chat</h4>
        <button
          type="button"
          className="dm-edit-close"
          aria-label="Close edit chat"
          disabled={busy}
          onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <form
        className="dm-edit-name-form"
        onSubmit={(event) => void handleRename(event)}>
        <label htmlFor="dm-edit-room-name">Chat name</label>
        <div className="dm-edit-name-row">
          <input
            id="dm-edit-room-name"
            type="text"
            value={nameDraft}
            maxLength={MAX_CHAT_NAME_LENGTH}
            placeholder="Optional chat name"
            disabled={busy}
            onChange={(event) =>
              setNameDraft(event.target.value)
            }
          />
          <button
            type="submit"
            disabled={busy || trimmedName === currentName}>
            Save name
          </button>
        </div>
      </form>

      <div className="dm-edit-section">
        <h5>
          People in this chat ({room.participantIds.length})
        </h5>
        <ul className="dm-member-list">
          {room.participantIds.map((participantId) => {
            const label = participantDisplayName(participantId);
            const isSelf = participantId === userId;
            return (
              <li
                key={participantId}
                className="dm-member-item">
                <span>{label}</span>
                <button
                  type="button"
                  className={
                    isSelf
                      ? "dm-remove-member dm-leave-chat"
                      : "dm-remove-member"
                  }
                  disabled={busy}
                  aria-label={
                    isSelf
                      ? "Leave chat"
                      : `Remove ${label} from chat`
                  }
                  onClick={() =>
                    void handleRemoveParticipant(participantId)
                  }>
                  {isSelf ? "Leave chat" : "Remove"}
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="dm-edit-section">
        <label htmlFor="dm-edit-add-username">Add people</label>
        <input
          id="dm-edit-add-username"
          type="search"
          autoComplete="off"
          value={query}
          placeholder="Search by username (2+ characters)"
          disabled={busy}
          onChange={(event) => {
            const value = event.target.value;
            setQuery(value);
            setSearchResults([]);
            setSearchError(null);
            setSearching(value.trim().length >= 2);
          }}
        />
        {query.trim().length >= 2 && searching && (
          <p className="dm-edit-hint">Searching usernames…</p>
        )}
        {query.trim().length >= 2 &&
          !searching &&
          !searchError &&
          searchResults.length === 0 && (
            <p className="dm-edit-hint">
              No matching usernames found.
            </p>
          )}
        {searchError && (
          <p className="dm-error" role="alert">
            Could not search usernames: {searchError}
          </p>
        )}
        {searchResults.length > 0 && (
          <div
            className="dm-search-results"
            aria-label="Matching people to add">
            {searchResults.map((contact) => {
              const inChat = room.participantIds.includes(
                contact.id
              );
              return (
                <label
                  key={contact.id}
                  className="dm-search-result">
                  <input
                    type="checkbox"
                    checked={
                      inChat ||
                      selectedToAdd.includes(contact.id)
                    }
                    disabled={busy || inChat}
                    onChange={(event) =>
                      setSelectedToAdd((current) =>
                        event.target.checked
                          ? [...current, contact.id]
                          : current.filter(
                              (id) => id !== contact.id
                            )
                      )
                    }
                  />
                  <span>
                    {contact.username}
                    {inChat ? " (in chat)" : ""}
                  </span>
                </label>
              );
            })}
          </div>
        )}
        {selectedToAdd.length > 0 && (
          <div className="dm-selected-users">
            <span>Selected</span>
            {selectedToAdd.map((id) => (
              <button
                key={id}
                type="button"
                disabled={busy}
                onClick={() =>
                  setSelectedToAdd((current) =>
                    current.filter(
                      (selected) => selected !== id
                    )
                  )
                }>
                {chatMemberLabel(id, knownContacts)} ×
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          className="dm-add-members-button"
          disabled={busy || selectedToAdd.length === 0}
          onClick={() => void handleAddPeople()}>
          {busy ? "Updating…" : "Add to chat"}
        </button>
      </div>

      {notice && (
        <p className="dm-notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="dm-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
