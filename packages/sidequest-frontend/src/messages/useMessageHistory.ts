import {
  useCallback,
  useEffect,
  useRef,
  useState
} from "react";
import {
  compareMessageOrder,
  mergeHistory,
  type HistoryMessage,
  type MessagePage
} from "./messageHistory";

type HistoryState<T> = {
  scope: string | null;
  messages: T[];
  loaded: boolean;
  hasOlder: boolean;
  cursor?: HistoryMessage;
  loadingOlder: boolean;
  error: string;
  olderError: string;
};

export function useMessageHistory<T extends HistoryMessage>(
  scope: string | null,
  fetchPage: (
    before?: HistoryMessage
  ) => Promise<MessagePage<T>>,
  beforePrepend: () => void,
  merge: (...groups: T[][]) => T[] = mergeHistory
) {
  const empty = useCallback(
    (): HistoryState<T> => ({
      scope,
      messages: [],
      loaded: false,
      hasOlder: false,
      loadingOlder: false,
      error: "",
      olderError: ""
    }),
    [scope]
  );
  const [state, setState] = useState<HistoryState<T>>(empty);
  const current = useRef(state);
  const runtime = useRef({
    scope,
    active: false,
    refreshing: false,
    loadingOlder: false,
    removed: new Set<string>()
  });
  useEffect(() => {
    if (current.current.scope !== scope)
      current.current = empty();
    const owner = {
      scope,
      active: true,
      refreshing: false,
      loadingOlder: false,
      removed: new Set<string>()
    };
    runtime.current = owner;
    return () => {
      owner.active = false;
    };
  }, [scope, fetchPage, empty]);

  const update = useCallback(
    (change: (state: HistoryState<T>) => HistoryState<T>) => {
      const next = change(
        current.current.scope === scope
          ? current.current
          : empty()
      );
      current.current = next;
      setState(next);
    },
    [scope, empty]
  );

  const refresh = useCallback(async () => {
    const owner = runtime.current;
    if (
      !scope ||
      owner.scope !== scope ||
      !owner.active ||
      owner.refreshing
    )
      return;
    owner.refreshing = true;
    const snapshot =
      current.current.scope === scope
        ? current.current.messages
        : [];
    try {
      let page = await fetchPage();
      if (!owner.active) return;
      const newestKnown = snapshot.at(-1);
      // A busy conversation may gain more than one page while the tab is
      // hidden. Bridge back to the known history instead of leaving a gap.
      while (
        newestKnown &&
        page.hasOlder &&
        page.messages[0] &&
        compareMessageOrder(page.messages[0], newestKnown) > 0
      ) {
        const older = await fetchPage(page.messages[0]);
        if (!owner.active) return;
        if (
          older.hasOlder &&
          (!older.messages[0] ||
            compareMessageOrder(
              older.messages[0],
              page.messages[0]
            ) >= 0)
        ) {
          throw new Error("Message history did not advance.");
        }
        page = {
          messages: merge(older.messages, page.messages),
          hasOlder: older.hasOlder
        };
      }
      update((previous) => {
        const originals = new Map(
          snapshot.map((message) => [message.id, message])
        );
        const incoming = new Set(
          page.messages.map((message) => message.id)
        );
        const oldest = page.messages[0];
        // Reconcile deletions in the refreshed window, while retaining loaded
        // history and any sends or updates that completed during the request.
        const retained = previous.messages.filter(
          (message) =>
            originals.get(message.id) !== message ||
            incoming.has(message.id) ||
            (page.hasOlder &&
              oldest &&
              compareMessageOrder(message, oldest) < 0)
        );
        return {
          ...previous,
          messages: merge(
            retained,
            page.messages.filter(
              (message) => !owner.removed.has(message.id)
            )
          ),
          loaded: true,
          error: "",
          cursor: previous.loaded ? previous.cursor : oldest,
          hasOlder: previous.loaded
            ? previous.hasOlder
            : page.hasOlder
        };
      });
    } catch {
      if (owner.active)
        update((previous) => ({
          ...previous,
          error: "Could not load messages. Please try again."
        }));
    } finally {
      owner.refreshing = false;
    }
  }, [scope, fetchPage, merge, update]);

  const loadOlder = useCallback(async () => {
    const owner = runtime.current;
    const previous = current.current;
    if (
      !scope ||
      !owner.active ||
      owner.scope !== scope ||
      owner.loadingOlder ||
      previous.scope !== scope ||
      !previous.loaded ||
      !previous.hasOlder ||
      !previous.cursor
    )
      return;
    owner.loadingOlder = true;
    update((value) => ({
      ...value,
      loadingOlder: true,
      olderError: ""
    }));
    try {
      const page = await fetchPage(previous.cursor);
      if (!owner.active) return;
      beforePrepend();
      update((value) => ({
        ...value,
        messages: merge(
          page.messages.filter(
            (message) => !owner.removed.has(message.id)
          ),
          value.messages
        ),
        cursor: page.messages[0] ?? value.cursor,
        hasOlder: page.hasOlder,
        loadingOlder: false
      }));
    } catch {
      if (owner.active)
        update((value) => ({
          ...value,
          loadingOlder: false,
          olderError:
            "Could not load older messages. Please try again."
        }));
    } finally {
      owner.loadingOlder = false;
    }
  }, [scope, fetchPage, merge, update, beforePrepend]);

  const upsert = useCallback(
    (messages: T[]) => {
      if (
        !runtime.current.active ||
        runtime.current.scope !== scope
      )
        return;
      update((previous) => ({
        ...previous,
        messages: merge(previous.messages, messages)
      }));
    },
    [scope, update, merge]
  );
  const remove = useCallback(
    (id: string) => {
      const owner = runtime.current;
      if (!owner.active || owner.scope !== scope) return;
      owner.removed.add(id);
      update((previous) => ({
        ...previous,
        messages: previous.messages.filter(
          (message) => message.id !== id
        )
      }));
    },
    [scope, update]
  );
  // Reset during a scope change so quickly returning to a previous room
  // cannot restore loading flags from a request that was already cancelled.
  if (state.scope !== scope) setState(empty());
  const visible = state.scope === scope ? state : empty();
  return { ...visible, refresh, loadOlder, upsert, remove };
}
