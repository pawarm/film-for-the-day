/**
 * Makes the scripts' Wikidata requests polite: a descriptive User-Agent (the
 * query service refuses requests without one), and on 429 a wait of as long
 * as Wikidata asks, or a minute when it doesn't say, before trying again.
 * Import it before anything that queries Wikidata.
 */
export function useWikidataFetch(agent: string): void {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const withAgent = {
      ...init,
      headers: { ...(init.headers as Record<string, string>), 'User-Agent': agent },
    };
    for (;;) {
      const resp = await realFetch(input, withAgent);
      if (resp.status !== 429) return resp;
      const wait = Number(resp.headers.get('retry-after')) || 60;
      console.log(`Wikidata asks to wait (${wait}s)…`);
      await new Promise((r) => setTimeout(r, (wait + 2) * 1000));
    }
  };
}
