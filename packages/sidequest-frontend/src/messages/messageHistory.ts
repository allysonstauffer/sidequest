import type { SupabaseClient } from "@supabase/supabase-js";

export const MESSAGE_PAGE_SIZE = 100;

export type HistoryMessage = { id: string; created_at: string };
export type MessagePage<T> = {
  messages: T[];
  hasOlder: boolean;
};

export function compareMessageOrder(
  a: HistoryMessage,
  b: HistoryMessage
): number {
  const time = (value: string) => {
    const micros = /\.(\d+)/.exec(value)?.[1] ?? "";
    return (
      BigInt(Date.parse(value)) * 1000n +
      BigInt(micros.padEnd(6, "0").slice(3, 6))
    );
  };
  const difference = time(a.created_at) - time(b.created_at);
  if (difference !== 0n) return difference < 0n ? -1 : 1;
  if (/^\d+$/.test(a.id) && /^\d+$/.test(b.id)) {
    const ids = BigInt(a.id) - BigInt(b.id);
    return ids === 0n ? 0 : ids < 0n ? -1 : 1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function mergeHistory<T extends HistoryMessage>(
  ...groups: T[][]
): T[] {
  const messages = new Map<string, T>();
  for (const group of groups)
    for (const message of group)
      messages.set(message.id, message);
  return [...messages.values()].sort(compareMessageOrder);
}

export async function loadMessagePage<T extends HistoryMessage>(
  client: Pick<SupabaseClient, "from">,
  options: {
    table: string;
    fields: string;
    conversationColumn: string;
    conversationId: string;
    parse: (row: unknown) => T;
  },
  before?: HistoryMessage
): Promise<MessagePage<T>> {
  let query = client
    .from(options.table)
    .select(options.fields)
    .eq(options.conversationColumn, options.conversationId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (before) {
    // These values enter PostgREST's raw OR syntax, so accept only database IDs
    // and timestamps. Retain microseconds rather than round-tripping via Date.
    if (
      !/^(\d+|[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})$/i.test(
        before.id
      ) ||
      !/^[\dTZ:+.-]+$/i.test(before.created_at) ||
      !Number.isFinite(Date.parse(before.created_at))
    ) {
      throw new Error(
        "Could not load older messages. Reopen this conversation and try again."
      );
    }
    query = query.or(
      `created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`
    );
  }
  const { data, error } = await query.limit(
    MESSAGE_PAGE_SIZE + 1
  );
  if (error) throw new Error(error.message);
  const messages = (data ?? [])
    .slice(0, MESSAGE_PAGE_SIZE)
    .map(options.parse);
  // Validate dates before they are used for ordering or pagination.
  if (
    messages.some(
      (message) =>
        !Number.isFinite(Date.parse(message.created_at))
    )
  ) {
    throw new Error(
      "Could not read message history. Please try again."
    );
  }
  return {
    messages: messages.sort(compareMessageOrder),
    hasOlder: (data?.length ?? 0) > MESSAGE_PAGE_SIZE
  };
}
