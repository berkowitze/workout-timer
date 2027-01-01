import { useEffect, useState } from "react";

export interface Loaded<T> {
  data?: T;
  error: string;
  reload: () => void;
}

/** Fetches whenever `key` changes. reload() keeps the current data on screen meanwhile. */
export function useLoad<T>(key: string, fetcher: () => Promise<T>): Loaded<T> {
  const [result, setResult] = useState<{ key: string; data?: T; error: string }>({
    key,
    error: "",
  });
  const [turn, setTurn] = useState(0);

  useEffect(() => {
    let current = true;
    fetcher().then(
      (data) => current && setResult({ key, data, error: "" }),
      (e: Error) => current && setResult({ key, error: e.message })
    );
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is everything fetcher depends on
  }, [key, turn]);

  const fresh = result.key === key;
  return {
    data: fresh ? result.data : undefined,
    error: fresh ? result.error : "",
    reload: () => {
      setResult((old) => ({ ...old, error: "" }));
      setTurn((n) => n + 1);
    },
  };
}
