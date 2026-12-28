/**
 * What a screen showed last, kept while the app is open: coming back shows it at
 * once, and what is new arrives behind. On trial in Texts and Statistics.
 */
import { QueryClient, useQuery } from "@tanstack/react-query";

const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 0, // what is kept is shown, and always asked for again
      gcTime: 24 * 3600_000,
      retry: false, // ours are visible: a button
      networkMode: "always", // without a connection it fails and says so, instead of waiting for ever
    },
  },
});

/** `key` says whose it is and everything the answer depends on. */
export function useKept<T>(key: readonly [screen: string, userId: string, ...rest: string[]], load: () => Promise<T>) {
  const { data, error, refetch } = useQuery({ queryKey: key, queryFn: load }, client);
  return { data, error, reload: () => void refetch() };
}

/** After deleting something, so that it is not seen again for a moment. */
export const forget = (screen: string) => client.removeQueries({ queryKey: [screen] });
export const forgetAll = () => client.clear();
