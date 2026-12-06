// @vitest-environment jsdom

import { createClient } from "@supabase/supabase-js";
import {
  act,
  cleanup,
  renderHook
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import {
  compareMessageOrder,
  loadMessagePage,
  type HistoryMessage,
  type MessagePage
} from "../../src/messages/messageHistory";
import { useMessageHistory } from "../../src/messages/useMessageHistory";
import { useMessageScroll } from "../../src/messages/useMessageScroll";
import {
  mergeMessages,
  type ChatMessage
} from "../../src/messages/chatMessages";

vi.mock("../../src/lib/supabase", () => ({ supabase: {} }));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const timestamp = "2026-12-01T10:00:00.123456+00:00";
const row = (id: number): HistoryMessage => ({
  id: String(id),
  created_at: timestamp
});
const page = (
  first: number,
  last: number,
  hasOlder: boolean
): MessagePage<HistoryMessage> => ({
  messages: Array.from(
    { length: last - first + 1 },
    (_, index) => row(first + index)
  ),
  hasOlder
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}

test("cursor pagination reaches every message even when timestamps tie and new messages arrive", async () => {
  let newest = 205;
  const requests: URL[] = [];
  const fetch = vi.fn(
    async (input: Parameters<typeof globalThis.fetch>[0]) => {
      const url = new URL(
        typeof input === "string" || input instanceof URL
          ? input
          : input.url
      );
      requests.push(url);
      const cursorId = /id.lt.(\d+)/.exec(
        url.searchParams.get("or") ?? ""
      )?.[1];
      const last = cursorId ? Number(cursorId) - 1 : newest;
      const rows = Array.from(
        { length: Math.min(last, 101) },
        (_, index) => row(last - index)
      );
      return new Response(JSON.stringify(rows), {
        headers: { "content-type": "application/json" }
      });
    }
  );
  const client = createClient(
    "https://example.supabase.co",
    "test-key",
    { global: { fetch }, auth: { persistSession: false } }
  );
  const options = {
    table: "messages",
    fields: "id,created_at",
    conversationColumn: "room_id",
    conversationId: "1",
    parse: (value: unknown) => value as HistoryMessage
  };
  const first = await loadMessagePage(client, options);
  expect(first.messages).toHaveLength(100);
  expect(first.messages[0].id).toBe("106");
  expect(first.messages.at(-1)?.id).toBe("205");
  expect(first.hasOlder).toBe(true);
  newest = 206;
  const second = await loadMessagePage(
    client,
    options,
    first.messages[0]
  );
  const third = await loadMessagePage(
    client,
    options,
    second.messages[0]
  );
  expect(second.messages).toHaveLength(100);
  expect(third.messages.map((value) => value.id)).toEqual([
    "1",
    "2",
    "3",
    "4",
    "5"
  ]);
  expect(third.hasOlder).toBe(false);
  expect(
    new Set(
      [
        ...third.messages,
        ...second.messages,
        ...first.messages
      ].map((value) => value.id)
    ).size
  ).toBe(205);
  expect(requests[0].searchParams.get("order")).toBe(
    "created_at.desc,id.desc"
  );
  expect(requests[0].searchParams.get("room_id")).toBe("eq.1");
  expect(requests[1].searchParams.get("or")).toContain(
    `created_at.eq.${timestamp},id.lt.106`
  );
});

test("an exact 100-row history has no extra page and UUID cursors are supported", async () => {
  const fetch = vi.fn(
    async () =>
      new Response(
        JSON.stringify(page(1, 100, false).messages.reverse()),
        { headers: { "content-type": "application/json" } }
      )
  );
  const client = createClient(
    "https://example.supabase.co",
    "test-key",
    { global: { fetch }, auth: { persistSession: false } }
  );
  const options = {
    table: "community_messages",
    fields: "id,created_at",
    conversationColumn: "community_id",
    conversationId: "community-1",
    parse: (value: unknown) => value as HistoryMessage
  };
  const result = await loadMessagePage(client, options, {
    ...row(1),
    id: "00000000-0000-4000-8000-000000000001"
  });
  expect(result.hasOlder).toBe(false);
  await expect(
    loadMessagePage(client, options, {
      ...row(1),
      id: "1),id.gt.0"
    })
  ).rejects.toThrow("Reopen this conversation");
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("ordering preserves microseconds and compares bigint IDs numerically", () => {
  expect(compareMessageOrder(row(9), row(10))).toBeLessThan(0);
  expect(
    compareMessageOrder(
      {
        ...row(10),
        created_at: "2026-12-01T10:00:00.123455+00:00"
      },
      row(9)
    )
  ).toBeLessThan(0);
});

test("older pages survive refreshes, duplicates are merged, and exhausted history stops loading", async () => {
  const fetchPage = vi
    .fn()
    .mockResolvedValueOnce(page(101, 200, true))
    .mockResolvedValueOnce(page(1, 100, false))
    .mockResolvedValueOnce(page(102, 201, true));
  const beforePrepend = vi.fn();
  const { result } = renderHook(() =>
    useMessageHistory("room-1", fetchPage, beforePrepend)
  );
  await act(() => result.current.refresh());
  await act(() => result.current.loadOlder());
  expect(result.current.messages).toHaveLength(200);
  expect(result.current.hasOlder).toBe(false);
  await act(() => result.current.refresh());
  expect(result.current.messages).toHaveLength(201);
  expect(result.current.messages[0].id).toBe("1");
  await act(() => result.current.loadOlder());
  expect(fetchPage).toHaveBeenCalledTimes(3);
  expect(beforePrepend).toHaveBeenCalledTimes(1);
});

test("older-page failures are retryable without losing the current history or cursor", async () => {
  const pending = deferred<MessagePage<HistoryMessage>>();
  const fetchPage = vi
    .fn()
    .mockResolvedValueOnce(page(101, 200, true))
    .mockRejectedValueOnce(new Error("offline"))
    .mockReturnValueOnce(pending.promise);
  const { result } = renderHook(() =>
    useMessageHistory("room-1", fetchPage, vi.fn())
  );
  await act(() => result.current.refresh());
  await act(() => result.current.loadOlder());
  expect(result.current.olderError).toContain(
    "Could not load older messages"
  );
  expect(result.current.messages).toHaveLength(100);
  act(() => {
    void result.current.loadOlder();
    void result.current.loadOlder();
  });
  expect(fetchPage).toHaveBeenCalledTimes(3);
  expect(fetchPage.mock.calls[2][0]).toEqual(row(101));
  expect(result.current.loadingOlder).toBe(true);
  await act(async () => {
    pending.resolve(page(1, 100, false));
  });
  expect(result.current.olderError).toBe("");
  expect(result.current.messages).toHaveLength(200);
});

test("switching conversations ignores late pages and resets the history controls", async () => {
  const pending = deferred<MessagePage<HistoryMessage>>();
  const fetchA = vi
    .fn()
    .mockResolvedValueOnce(page(101, 200, true))
    .mockReturnValueOnce(pending.promise);
  const fetchB = vi.fn().mockResolvedValue(page(1, 2, false));
  const { result, rerender } = renderHook(
    ({ scope, fetchPage }) =>
      useMessageHistory(scope, fetchPage, vi.fn()),
    { initialProps: { scope: "A", fetchPage: fetchA } }
  );
  await act(() => result.current.refresh());
  act(() => {
    void result.current.loadOlder();
  });
  rerender({ scope: "B", fetchPage: fetchB });
  expect(result.current.messages).toEqual([]);
  expect(result.current.loadingOlder).toBe(false);
  await act(() => result.current.refresh());
  await act(async () => {
    pending.resolve(page(1, 100, false));
  });
  expect(result.current.messages).toEqual([row(1), row(2)]);
  expect(result.current.hasOlder).toBe(false);
});

test("a refresh reconciles deletions but keeps a send completed during that refresh", async () => {
  const pending = deferred<MessagePage<HistoryMessage>>();
  const fetchPage = vi
    .fn()
    .mockResolvedValueOnce(page(1, 2, false))
    .mockReturnValueOnce(pending.promise);
  const { result } = renderHook(() =>
    useMessageHistory("room", fetchPage, vi.fn())
  );
  await act(() => result.current.refresh());
  act(() => {
    void result.current.refresh();
    result.current.upsert([row(3)]);
  });
  await act(async () => {
    pending.resolve({ messages: [row(2)], hasOlder: false });
  });
  expect(result.current.messages).toEqual([row(2), row(3)]);
});

test("a stale older page cannot resurrect unsent DM content", async () => {
  const dm = (id: number, unsent = false): ChatMessage => ({
    ...row(id),
    room_id: "1",
    sender_id: "user-1",
    text: unsent ? "Message unsent" : "Original",
    image_path: null,
    unsent_at: unsent ? timestamp : null
  });
  const pending = deferred<MessagePage<ChatMessage>>();
  const fetchPage = vi
    .fn()
    .mockResolvedValueOnce({
      messages: [dm(2)],
      hasOlder: true
    })
    .mockReturnValueOnce(pending.promise);
  const { result } = renderHook(() =>
    useMessageHistory("room", fetchPage, vi.fn(), mergeMessages)
  );
  await act(() => result.current.refresh());
  act(() => {
    void result.current.loadOlder();
    result.current.upsert([dm(1, true)]);
  });
  await act(async () => {
    pending.resolve({ messages: [dm(1)], hasOlder: false });
  });
  expect(result.current.messages[0].text).toBe(
    "Message unsent"
  );
});

test("prepending messages preserves the first visible message instead of jumping to the bottom", () => {
  const { result, rerender } = renderHook(() =>
    useMessageScroll("room")
  );
  const container = document.createElement("div");
  const visibleMessage = document.createElement("div");
  visibleMessage.dataset.messageId = "101";
  container.append(visibleMessage);
  let addedHeight = 0;
  Object.defineProperties(container, {
    scrollHeight: { get: () => 1000 + addedHeight },
    clientHeight: { get: () => 200 }
  });
  vi.spyOn(container, "getBoundingClientRect").mockReturnValue({
    top: 0
  } as DOMRect);
  vi.spyOn(
    visibleMessage,
    "getBoundingClientRect"
  ).mockImplementation(
    () =>
      ({
        top: 100 + addedHeight - container.scrollTop,
        bottom: 140 + addedHeight - container.scrollTop
      }) as DOMRect
  );
  result.current.scrollRef.current = container;
  container.scrollTop = 80;
  result.current.onScroll();
  result.current.beforePrepend();
  addedHeight = 500;
  rerender();
  expect(container.scrollTop).toBe(580);
  expect(visibleMessage.getBoundingClientRect().top).toBe(20);
  rerender();
  expect(container.scrollTop).toBe(580);
});

test("refreshing after more than 100 new messages bridges the gap to existing history", async () => {
  const fetchPage = vi
    .fn()
    .mockResolvedValueOnce(page(1, 100, false))
    .mockResolvedValueOnce(page(201, 300, true))
    .mockResolvedValueOnce(page(101, 200, true))
    .mockResolvedValueOnce(page(1, 100, false));
  const { result } = renderHook(() =>
    useMessageHistory("room", fetchPage, vi.fn())
  );
  await act(() => result.current.refresh());
  await act(() => result.current.refresh());
  expect(
    result.current.messages.map((value) => Number(value.id))
  ).toEqual(
    Array.from({ length: 300 }, (_, index) => index + 1)
  );
  expect(result.current.hasOlder).toBe(false);
});

test("a page loaded before a local deletion cannot restore the deleted message", async () => {
  const pending = deferred<MessagePage<HistoryMessage>>();
  const fetchPage = vi
    .fn()
    .mockResolvedValueOnce(page(101, 200, true))
    .mockReturnValueOnce(pending.promise);
  const { result } = renderHook(() =>
    useMessageHistory("room", fetchPage, vi.fn())
  );
  await act(() => result.current.refresh());
  act(() => {
    void result.current.loadOlder();
    result.current.remove("100");
  });
  await act(async () => {
    pending.resolve(page(1, 100, false));
  });
  expect(result.current.messages).toHaveLength(199);
  expect(
    result.current.messages.some((value) => value.id === "100")
  ).toBe(false);
});

test("initial history errors can be retried and empty conversations have no older page", async () => {
  const fetchPage = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ messages: [], hasOlder: false });
  const { result } = renderHook(() =>
    useMessageHistory("room", fetchPage, vi.fn())
  );
  await act(() => result.current.refresh());
  expect(result.current.error).toContain(
    "Could not load messages"
  );
  expect(result.current.loaded).toBe(false);
  await act(() => result.current.refresh());
  expect(result.current.loaded).toBe(true);
  expect(result.current.error).toBe("");
  expect(result.current.hasOlder).toBe(false);
});

test("quickly returning to a room resets cancelled loading state and ignores stale callbacks", async () => {
  const pending = deferred<MessagePage<HistoryMessage>>();
  const fetchPage = vi
    .fn()
    .mockResolvedValueOnce(page(101, 200, true))
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValue(page(101, 200, true));
  const { result, rerender } = renderHook(
    ({ scope }) => useMessageHistory(scope, fetchPage, vi.fn()),
    { initialProps: { scope: "A" } }
  );
  await act(() => result.current.refresh());
  const oldUpsert = result.current.upsert;
  act(() => {
    void result.current.loadOlder();
  });
  rerender({ scope: "B" });
  act(() => {
    oldUpsert([row(500)]);
  });
  expect(result.current.messages).toEqual([]);
  rerender({ scope: "A" });
  expect(result.current.loadingOlder).toBe(false);
  expect(result.current.loaded).toBe(false);
  await act(() => result.current.refresh());
  await act(async () => {
    pending.resolve(page(1, 100, false));
  });
  expect(result.current.messages).toHaveLength(100);
  expect(result.current.hasOlder).toBe(true);
});
