import type { SupabaseClient } from "@supabase/supabase-js";

export type ChatContact = { id: string; username: string };

export type ChatRoom = {
  id: string;
  name: string | null;
  created_at: string;
  participantIds: string[];
};

export const MAX_CHAT_NAME_LENGTH = 80;

export function chatMemberLabel(
  id: string,
  contacts: ChatContact[]
): string {
  return (
    contacts.find((contact) => contact.id === id)?.username ??
    `Member ${id.slice(0, 8)}`
  );
}

export function chatRoomLabel(
  room: ChatRoom,
  userId: string,
  contacts: ChatContact[]
): string {
  if (room.name) return room.name;
  const otherMembers = room.participantIds.filter(
    (id) => id !== userId
  );
  return otherMembers.length
    ? otherMembers
        .map((id) => chatMemberLabel(id, contacts))
        .join(", ")
    : "Chat";
}

async function requireSignedInUser(
  client: Pick<SupabaseClient, "auth">,
  userId: string
) {
  const { data: auth, error: authError } =
    await client.auth.getSession();
  if (authError || auth.session?.user.id !== userId) {
    throw new Error(
      "Please sign in again before editing this chat."
    );
  }
}

function rpcErrorMessage(
  error: { code?: string; message?: string },
  fallback: string
): string {
  return error.code === "22023" || error.code === "42501"
    ? (error.message ?? fallback)
    : fallback;
}

export async function addChatParticipants(
  client: Pick<SupabaseClient, "auth" | "rpc">,
  input: {
    roomId: string;
    userId: string;
    memberIds: string[];
  }
): Promise<{ room_id: string; participant_ids: string[] }> {
  const memberIds = [
    ...new Set(
      input.memberIds
        .map((id) => id.trim())
        .filter((id) => id.length > 0)
    )
  ];
  if (!memberIds.length) {
    throw new Error("Select at least one person to add.");
  }
  await requireSignedInUser(client, input.userId);
  const { data, error } = await client.rpc(
    "add_room_participants",
    {
      p_room_id: String(input.roomId),
      p_member_ids: memberIds
    }
  );
  if (error) {
    throw new Error(
      rpcErrorMessage(
        error,
        "Could not add people to this chat. Please try again."
      )
    );
  }
  if (
    !data ||
    typeof data !== "object" ||
    (data as { room_id?: unknown }).room_id !==
      String(input.roomId) ||
    !Array.isArray(
      (data as { participant_ids?: unknown }).participant_ids
    )
  ) {
    throw new Error(
      "The server did not confirm the updated chat members. Refresh before retrying."
    );
  }
  const row = data as {
    room_id: string;
    participant_ids: unknown[];
  };
  if (
    !row.participant_ids.every((id) => typeof id === "string")
  ) {
    throw new Error(
      "The server did not confirm the updated chat members. Refresh before retrying."
    );
  }
  return {
    room_id: row.room_id,
    participant_ids: row.participant_ids
  };
}

export async function removeChatParticipant(
  client: Pick<SupabaseClient, "auth" | "rpc">,
  input: {
    roomId: string;
    userId: string;
    targetUserId: string;
  }
): Promise<{
  room_id: string;
  removed_user_id: string | null;
  participant_ids: string[];
}> {
  if (!input.targetUserId.trim()) {
    throw new Error("Choose a participant to remove.");
  }
  await requireSignedInUser(client, input.userId);
  const { data, error } = await client.rpc(
    "remove_room_participant",
    {
      p_room_id: String(input.roomId),
      p_user_id: input.targetUserId
    }
  );
  if (error) {
    throw new Error(
      rpcErrorMessage(
        error,
        "Could not remove this person from the chat. Please try again."
      )
    );
  }
  if (
    !data ||
    typeof data !== "object" ||
    (data as { room_id?: unknown }).room_id !==
      String(input.roomId) ||
    !Array.isArray(
      (data as { participant_ids?: unknown }).participant_ids
    )
  ) {
    throw new Error(
      "The server did not confirm removing that participant. Refresh before retrying."
    );
  }
  const row = data as {
    room_id: string;
    removed_user_id?: unknown;
    participant_ids: unknown[];
  };
  if (
    (row.removed_user_id !== null &&
      row.removed_user_id !== undefined &&
      typeof row.removed_user_id !== "string") ||
    !row.participant_ids.every((id) => typeof id === "string")
  ) {
    throw new Error(
      "The server did not confirm removing that participant. Refresh before retrying."
    );
  }
  return {
    room_id: row.room_id,
    removed_user_id:
      (row.removed_user_id as string | null | undefined) ??
      null,
    participant_ids: row.participant_ids
  };
}

export async function renameChatRoom(
  client: Pick<SupabaseClient, "auth" | "rpc">,
  input: {
    roomId: string;
    userId: string;
    name: string;
  }
): Promise<{ room_id: string; name: string | null }> {
  const trimmed = input.name.trim();
  if (trimmed.length > MAX_CHAT_NAME_LENGTH) {
    throw new Error(
      `Chat name must be ${MAX_CHAT_NAME_LENGTH} characters or fewer.`
    );
  }
  await requireSignedInUser(client, input.userId);
  const { data, error } = await client.rpc("rename_room", {
    p_room_id: String(input.roomId),
    p_name: trimmed || null
  });
  if (error) {
    throw new Error(
      rpcErrorMessage(
        error,
        "Could not update the chat name. Please try again."
      )
    );
  }
  if (
    !data ||
    typeof data !== "object" ||
    (data as { room_id?: unknown }).room_id !==
      String(input.roomId)
  ) {
    throw new Error(
      "The server did not confirm the chat name. Refresh before retrying."
    );
  }
  const row = data as { room_id: string; name?: unknown };
  if (
    row.name !== null &&
    row.name !== undefined &&
    typeof row.name !== "string"
  ) {
    throw new Error(
      "The server did not confirm the chat name. Refresh before retrying."
    );
  }
  return {
    room_id: row.room_id,
    name: (row.name as string | null | undefined) ?? null
  };
}
