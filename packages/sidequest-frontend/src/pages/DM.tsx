import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent
} from "react";
import { useAuth } from "../auth/useAuth";
import { supabase } from "../lib/supabase";
import DashboardLayout from "../components/DashboardLayout";
import { useUnreadMessages } from "../messages/useUnreadMessages";
import UnreadMessagesBadge from "../messages/UnreadMessagesBadge";
import { ImagePlus, X } from "lucide-react";
import { compressImage } from "../components/compression";
import {
  MESSAGE_FIELDS,
  mergeMessages,
  parseChatMessage,
  sendChatMessage,
  unsendChatMessage,
  validateMessageImage,
  type ChatMessage
} from "../messages/chatMessages";
import ChatMessageBubble from "../messages/ChatMessageBubble";
import EditChatPanel from "../messages/EditChatPanel";
import {
  chatMemberLabel,
  chatRoomLabel,
  MAX_CHAT_NAME_LENGTH,
  type ChatContact,
  type ChatRoom
} from "../messages/chatRooms";
import "./DM.css";

type Message = ChatMessage;

export default function DM() {
  const { session } = useAuth();
  const {
    roomCounts,
    revision,
    error: unreadError,
    refresh: refreshUnread,
    markRoomRead
  } = useUnreadMessages();
  const userId = session?.user.id ?? null;
  const [contacts, setContacts] = useState<ChatContact[]>([]);
  const [knownContacts, setKnownContacts] = useState<
    ChatContact[]
  >([]);
  const [usernameQuery, setUsernameQuery] = useState("");
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactsError, setContactsError] = useState<
    string | null
  >(null);
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [activeRoomId, setActiveRoomId] = useState<
    string | null
  >(null);
  const [editingRoomId, setEditingRoomId] = useState<
    string | null
  >(null);
  const activeRoomIdRef = useRef(activeRoomId);
  const [messageState, setMessageState] = useState<{
    roomId: string | null;
    messages: Message[];
    loaded: boolean;
  }>({ roomId: null, messages: [], loaded: false });
  const [selectedUsers, setSelectedUsers] = useState<string[]>(
    []
  );
  const [roomName, setRoomName] = useState("");
  const [draft, setDraft] = useState("");
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [attachment, setAttachment] = useState<{
    roomId: string;
    file: File;
    previewUrl: string;
  } | null>(null);
  const pendingImage =
    attachment?.roomId === activeRoomId ? attachment : null;
  const [creating, setCreating] = useState(false);
  const [sending, setSending] = useState(false);
  const creatingRef = useRef(false);
  const sendingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [readError, setReadError] = useState("");

  useEffect(() => {
    return () => {
      if (attachment)
        URL.revokeObjectURL(attachment.previewUrl);
    };
  }, [attachment]);

  function chooseImage(file: File | undefined) {
    if (!file || !activeRoomId) return;
    try {
      validateMessageImage(file);
      setAttachment({
        roomId: activeRoomId,
        file,
        previewUrl: URL.createObjectURL(file)
      });
      setError(null);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not attach this image."
      );
    }
  }

  useEffect(() => {
    const field = draftRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${Math.min(field.scrollHeight, 128)}px`;
  }, [draft]);

  useEffect(() => {
    activeRoomIdRef.current = activeRoomId;
  }, [activeRoomId]);

  const mergeKnownContacts = useCallback(
    (discovered: ChatContact[]) => {
      if (!discovered.length) return;
      setKnownContacts((current) => {
        const byId = new Map(
          current.map((contact) => [contact.id, contact])
        );
        for (const contact of discovered)
          byId.set(contact.id, contact);
        return [...byId.values()];
      });
    },
    []
  );

  useEffect(() => {
    const query = usernameQuery.trim();
    if (query.length < 2) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setContactsLoading(true);
      const { data, error: searchError } = await supabase.rpc(
        "search_chat_users",
        { p_query: query }
      );
      if (!active) return;
      setContactsLoading(false);
      setContactsError(searchError?.message ?? null);
      if (!searchError) {
        const results = (data ?? []) as ChatContact[];
        setContacts(results);
        mergeKnownContacts(results);
      }
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [usernameQuery, mergeKnownContacts]);

  const refreshRooms = useCallback(async () => {
    if (!userId) return;
    const { data: memberships, error: membershipError } =
      await supabase
        .from("room_participants")
        .select("room_id")
        .eq("user_id", userId);
    if (membershipError) {
      setError(membershipError.message);
      setRoomsLoading(false);
      return;
    }
    const roomIds = (memberships ?? []).map(
      (row) => row.room_id
    );
    if (!roomIds.length) {
      setRooms([]);
      setActiveRoomId(null);
      setRoomsLoading(false);
      return;
    }
    const [roomResult, participantResult, nameResult] =
      await Promise.all([
        supabase
          .from("rooms")
          .select("id, name, created_at")
          .in("id", roomIds)
          .order("created_at", { ascending: false }),
        supabase
          .from("room_participants")
          .select("room_id, user_id")
          .in("room_id", roomIds),
        supabase.rpc("chat_participant_names")
      ]);
    if (roomResult.error || participantResult.error) {
      setError(
        (roomResult.error ?? participantResult.error)
          ?.message ?? "Unable to load chats."
      );
      setRoomsLoading(false);
      return;
    }
    if (!nameResult.error) {
      mergeKnownContacts(
        (nameResult.data ?? []) as ChatContact[]
      );
    }
    const nextRooms = (roomResult.data ?? []).map((room) => ({
      ...room,
      participantIds: (participantResult.data ?? [])
        .filter(
          (participant) => participant.room_id === room.id
        )
        .map((participant) => participant.user_id)
    }));
    setRooms(nextRooms);
    setActiveRoomId((current) =>
      nextRooms.some((room) => room.id === current)
        ? current
        : (nextRooms[0]?.id ?? null)
    );
    setRoomsLoading(false);
  }, [userId, mergeKnownContacts]);

  useEffect(() => {
    // The first state update happens after the membership request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshRooms();
  }, [refreshRooms, revision]);

  useEffect(() => {
    let active = true;
    if (!activeRoomId) return;
    let requestInFlight = false;
    async function loadMessages() {
      if (
        requestInFlight ||
        document.visibilityState === "hidden"
      )
        return;
      requestInFlight = true;
      try {
        const { data, error: historyError } = await supabase
          .from("messages")
          .select(MESSAGE_FIELDS)
          .eq("room_id", activeRoomId)
          .order("created_at", { ascending: false })
          .limit(100);
        if (!active) return;
        if (historyError) {
          setError(historyError.message);
        } else {
          const loadedMessages = (data ?? []).map(
            parseChatMessage
          );
          setMessageState((current) => ({
            roomId: activeRoomId,
            messages: mergeMessages(
              current.roomId === activeRoomId
                ? current.messages
                : [],
              loadedMessages
            ),
            loaded: true
          }));
        }
      } catch {
        if (active)
          setError(
            "Unable to load messages. Please try again."
          );
      } finally {
        requestInFlight = false;
      }
    }
    void loadMessages();
    const channel = supabase
      .channel(`chat-messages:${activeRoomId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "messages",
          filter: `room_id=eq.${activeRoomId}`
        },
        (payload) => {
          if (!active) return;
          try {
            const message = parseChatMessage(payload.new);
            if (message.room_id !== String(activeRoomId))
              return;
            setMessageState((current) => ({
              roomId: activeRoomId,
              messages: mergeMessages(
                current.roomId === activeRoomId
                  ? current.messages
                  : [],
                [message]
              ),
              loaded:
                current.roomId === activeRoomId &&
                current.loaded
            }));
          } catch {
            void loadMessages();
          }
        }
      )
      .subscribe((status) => {
        if (active && status === "SUBSCRIBED")
          void loadMessages();
      });
    const timer = window.setInterval(
      () => void loadMessages(),
      5000
    );
    const onVisible = () => {
      if (document.visibilityState === "visible")
        void loadMessages();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener(
        "visibilitychange",
        onVisible
      );
      void supabase.removeChannel(channel);
    };
  }, [activeRoomId, revision]);

  useEffect(() => {
    if (
      !activeRoomId ||
      messageState.roomId !== activeRoomId ||
      !messageState.loaded
    )
      return;
    let active = true;
    const acknowledge = async () => {
      if (
        document.visibilityState !== "visible" ||
        !document.hasFocus()
      )
        return;
      try {
        await markRoomRead(
          activeRoomId,
          messageState.messages.map((message) =>
            String(message.id)
          )
        );
        if (active) setReadError("");
      } catch (error) {
        if (active)
          setReadError(
            error instanceof Error
              ? error.message
              : "Could not mark this conversation as read."
          );
      }
    };
    void acknowledge();
    window.addEventListener("focus", acknowledge);
    document.addEventListener("visibilitychange", acknowledge);
    return () => {
      active = false;
      window.removeEventListener("focus", acknowledge);
      document.removeEventListener(
        "visibilitychange",
        acknowledge
      );
    };
  }, [activeRoomId, messageState, markRoomRead]);

  async function createChat() {
    if (creatingRef.current) return;
    setError(null);
    if (!selectedUsers.length) {
      setError("Select at least one person to chat with.");
      return;
    }
    creatingRef.current = true;
    setCreating(true);
    try {
      const { data: roomId, error: createError } =
        await supabase.rpc("create_room", {
          p_member_ids: selectedUsers,
          p_name: roomName.trim() || null
        });
      if (createError) {
        setError(createError.message);
        return;
      }
      setRoomName("");
      setSelectedUsers([]);
      setActiveRoomId(roomId);
      await refreshRooms();
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  }

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    const roomId = activeRoomId;
    if (
      (!text && !pendingImage) ||
      !roomId ||
      !userId ||
      sendingRef.current
    )
      return;
    sendingRef.current = true;
    setSending(true);
    setError(null);
    try {
      const image = pendingImage
        ? await compressImage(pendingImage.file)
        : null;
      const data = await sendChatMessage(supabase, {
        roomId,
        userId,
        text,
        image
      });
      if (activeRoomIdRef.current === roomId) {
        setMessageState((current) => ({
          roomId,
          messages: mergeMessages(
            current.roomId === roomId ? current.messages : [],
            [data]
          ),
          loaded: current.roomId === roomId && current.loaded
        }));
      }
      setDraft("");
      if (pendingImage) setAttachment(null);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not send your message. Please try again."
      );
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  async function unsendMessage(message: Message) {
    if (!userId) throw new Error("Please sign in again.");
    const saved = await unsendChatMessage(
      supabase,
      message,
      userId
    );
    setMessageState((current) =>
      String(current.roomId) === saved.room_id
        ? {
            ...current,
            messages: mergeMessages(current.messages, [saved])
          }
        : current
    );
    refreshUnread();
  }

  const activeRoom = rooms.find(
    (room) => room.id === activeRoomId
  );
  const editingRoom =
    activeRoom && editingRoomId === activeRoom.id
      ? activeRoom
      : null;
  const messages =
    messageState.roomId === activeRoomId
      ? messageState.messages
      : [];
  const historyLoading =
    Boolean(activeRoomId) &&
    (messageState.roomId !== activeRoomId ||
      !messageState.loaded);
  return (
    <DashboardLayout>
      <section className="dm" aria-labelledby="dm-title">
        <header className="page-header">
          <div>
            <p className="eyebrow">Messages</p>
            <h2 id="dm-title">Inbox</h2>
          </div>
        </header>
        {(unreadError || readError) && (
          <p className="dm-error" role="alert">
            {readError || unreadError}{" "}
            <button type="button" onClick={refreshUnread}>
              Retry
            </button>
          </p>
        )}
        <div className="dm-layout">
          <aside className="dm-sidebar">
            <h3>Start a chat</h3>
            <label htmlFor="dm-username">
              Search by username
            </label>
            <input
              id="dm-username"
              type="search"
              autoComplete="off"
              value={usernameQuery}
              placeholder="Enter at least 2 characters"
              disabled={creating}
              onChange={(event) => {
                setUsernameQuery(event.target.value);
                setContacts([]);
                setContactsError(null);
                setContactsLoading(
                  event.target.value.trim().length >= 2
                );
              }}
            />
            {usernameQuery.trim().length >= 2 &&
              contactsLoading && <p>Searching usernames…</p>}
            {usernameQuery.trim().length >= 2 &&
              !contactsLoading &&
              !contactsError &&
              contacts.length === 0 && (
                <p>No matching usernames found.</p>
              )}
            {contactsError && (
              <p role="alert">
                Could not search usernames: {contactsError}
              </p>
            )}
            {contacts.length > 0 && (
              <div
                className="dm-search-results"
                aria-label="Matching usernames">
                {contacts.map((contact) => (
                  <label
                    key={contact.id}
                    className="dm-search-result">
                    <input
                      type="checkbox"
                      checked={selectedUsers.includes(
                        contact.id
                      )}
                      disabled={creating}
                      onChange={(event) =>
                        setSelectedUsers((current) =>
                          event.target.checked
                            ? [...current, contact.id]
                            : current.filter(
                                (id) => id !== contact.id
                              )
                        )
                      }
                    />
                    <span>{contact.username}</span>
                  </label>
                ))}
              </div>
            )}
            {selectedUsers.length > 0 && (
              <div className="dm-selected-users">
                <span>Selected</span>
                {selectedUsers.map((id) => (
                  <button
                    key={id}
                    type="button"
                    disabled={creating}
                    onClick={() =>
                      setSelectedUsers((current) =>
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
            <label htmlFor="dm-room-name">
              Chat name (optional)
            </label>
            <input
              id="dm-room-name"
              value={roomName}
              maxLength={MAX_CHAT_NAME_LENGTH}
              disabled={creating}
              onChange={(event) =>
                setRoomName(event.target.value)
              }
            />
            <button
              type="button"
              disabled={
                creating ||
                sending ||
                selectedUsers.length === 0
              }
              onClick={() => void createChat()}>
              {creating ? "Creating…" : "Create chat"}
            </button>
            <h3>Your chats</h3>
            {roomsLoading && <p>Loading chats…</p>}
            {!roomsLoading && rooms.length === 0 && (
              <p>No chats yet.</p>
            )}
            <nav
              aria-label="Your chats"
              className="dm-room-list">
              {rooms.map((room) => (
                <button
                  key={room.id}
                  type="button"
                  disabled={sending}
                  aria-current={
                    room.id === activeRoomId
                      ? "page"
                      : undefined
                  }
                  onClick={() => {
                    setError(null);
                    setEditingRoomId(null);
                    setActiveRoomId(room.id);
                  }}>
                  <span>
                    {chatRoomLabel(
                      room,
                      userId ?? "",
                      knownContacts
                    )}
                  </span>
                  <UnreadMessagesBadge
                    count={roomCounts[room.id] ?? 0}
                  />
                </button>
              ))}
            </nav>
          </aside>
          <div className="dm-conversation">
            <div className="dm-conversation-header">
              <h3>
                {activeRoom
                  ? chatRoomLabel(
                      activeRoom,
                      userId ?? "",
                      knownContacts
                    )
                  : "Select a chat"}
              </h3>
              {activeRoom && (
                <button
                  type="button"
                  className="dm-edit-toggle"
                  aria-expanded={Boolean(editingRoom)}
                  onClick={() =>
                    setEditingRoomId((current) =>
                      current === activeRoom.id
                        ? null
                        : activeRoom.id
                    )
                  }>
                  {editingRoom ? "Done" : "Edit chat"}
                </button>
              )}
            </div>
            {editingRoom && userId && (
              <EditChatPanel
                key={editingRoom.id}
                room={editingRoom}
                userId={userId}
                knownContacts={knownContacts}
                onContactsDiscovered={mergeKnownContacts}
                onUpdated={async (options) => {
                  if (options?.leftRoom) setEditingRoomId(null);
                  await refreshRooms();
                  refreshUnread();
                }}
                onClose={() => setEditingRoomId(null)}
              />
            )}
            <div
              className="dm-messages"
              role="log"
              aria-label="Messages"
              aria-live="polite">
              {historyLoading && <p>Loading messages…</p>}
              {!historyLoading &&
                activeRoom &&
                messages.length === 0 && (
                  <p>No messages yet. Say hello!</p>
                )}
              {messages.map((message) => (
                <ChatMessageBubble
                  key={message.id}
                  message={message}
                  userId={userId ?? ""}
                  senderName={chatMemberLabel(
                    message.sender_id,
                    knownContacts
                  )}
                  onUnsend={unsendMessage}
                />
              ))}
            </div>
            {pendingImage && (
              <div className="dm-attachment-preview">
                <img
                  src={pendingImage.previewUrl}
                  alt="Selected image preview"
                />
                <span>{pendingImage.file.name}</span>
                <button
                  type="button"
                  disabled={sending}
                  aria-label="Remove attached image"
                  onClick={() => setAttachment(null)}>
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
            )}
            <form
              className="dm-compose"
              autoComplete="off"
              onSubmit={(event) => void sendMessage(event)}>
              <label className="dm-sr-only" htmlFor="dm-draft">
                Write a message
              </label>
              <input
                ref={imageInputRef}
                className="dm-sr-only"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label="Choose an image"
                tabIndex={-1}
                disabled={!activeRoomId || sending}
                onChange={(event) => {
                  chooseImage(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              <button
                type="button"
                className="dm-attach-button"
                aria-label="Attach image"
                disabled={!activeRoomId || sending}
                onClick={() => imageInputRef.current?.click()}>
                <ImagePlus size={22} aria-hidden="true" />
              </button>
              <textarea
                ref={draftRef}
                id="dm-draft"
                name="message"
                rows={1}
                autoComplete="off"
                enterKeyHint="send"
                value={draft}
                onChange={(event) =>
                  setDraft(event.target.value)
                }
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder="Message…"
                disabled={!activeRoomId || sending}
              />
              <button
                type="submit"
                disabled={
                  !activeRoomId ||
                  (!draft.trim() && !pendingImage) ||
                  sending
                }>
                {sending
                  ? pendingImage
                    ? "Sending photo…"
                    : "Sending…"
                  : "Send"}
              </button>
            </form>
            {error && (
              <p className="dm-error" role="alert">
                {error}
              </p>
            )}
          </div>
        </div>
      </section>
    </DashboardLayout>
  );
}
