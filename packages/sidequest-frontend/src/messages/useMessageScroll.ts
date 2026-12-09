import { useCallback, useLayoutEffect, useRef } from "react";

export function useMessageScroll<
  T extends HTMLElement = HTMLDivElement
>(scope: string | null) {
  const scrollRef = useRef<T>(null);
  const atBottom = useRef(true);
  const previousScope = useRef(scope);
  const anchor = useRef<{
    id?: string;
    top: number;
    height: number;
    scrollTop: number;
  } | null>(null);
  const beforePrepend = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    const top = element.getBoundingClientRect().top;
    const firstVisible = [
      ...element.querySelectorAll<HTMLElement>(
        "[data-message-id]"
      )
    ].find(
      (message) => message.getBoundingClientRect().bottom > top
    );
    anchor.current = {
      id: firstVisible?.dataset.messageId,
      top: firstVisible?.getBoundingClientRect().top ?? 0,
      height: element.scrollHeight,
      scrollTop: element.scrollTop
    };
    atBottom.current = false;
  }, []);
  useLayoutEffect(() => {
    if (previousScope.current !== scope) {
      previousScope.current = scope;
      atBottom.current = true;
      anchor.current = null;
    }
    const element = scrollRef.current;
    if (!element) return;
    const saved = anchor.current;
    if (saved) {
      const message = [
        ...element.querySelectorAll<HTMLElement>(
          "[data-message-id]"
        )
      ].find((row) => row.dataset.messageId === saved.id);
      element.scrollTop = message
        ? element.scrollTop +
          message.getBoundingClientRect().top -
          saved.top
        : saved.scrollTop + element.scrollHeight - saved.height;
      anchor.current = null;
    } else if (atBottom.current) {
      element.scrollTop = element.scrollHeight;
    }
  });
  const onScroll = useCallback(() => {
    const element = scrollRef.current;
    if (element)
      atBottom.current =
        element.scrollHeight -
          element.scrollTop -
          element.clientHeight <
        80;
  }, []);
  return { scrollRef, onScroll, beforePrepend };
}
