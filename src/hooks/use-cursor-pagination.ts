import { useCallback, useState } from "react";

export function useCursorPagination(resetKey: string) {
  const [state, setState] = useState<{ key: string; cursor?: string; back: string[] }>(() => ({
    key: resetKey,
    back: [],
  }));
  const effective = state.key === resetKey ? state : { key: resetKey, back: [] as string[] };

  const next = useCallback(
    (nextCursor: string) => {
      setState((current) => ({
        key: resetKey,
        cursor: nextCursor,
        back: [
          ...(current.key === resetKey ? current.back : []),
          current.key === resetKey ? (current.cursor ?? "") : "",
        ],
      }));
    },
    [resetKey],
  );

  const previous = useCallback(() => {
    setState((current) => {
      const back = current.key === resetKey ? [...current.back] : [];
      const cursor = back.pop();
      return { key: resetKey, cursor: cursor || undefined, back };
    });
  }, [resetKey]);

  return {
    cursor: effective.cursor,
    hasPrevious: effective.back.length > 0,
    next,
    previous,
  };
}
