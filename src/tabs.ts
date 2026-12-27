/*
 * In cookie mode every tab of the browser shares one refresh token, and it works once. Tabs take turns, and a tab that
 * waited finds the stamp of the one before it: the cookies are fresh already, so it does not refresh again.
 */
const NAME = 'fiali-renew';

interface Browser {
  navigator?: { locks?: { request(name: string, work: () => Promise<void>): Promise<void> } };
  localStorage?: { getItem(key: string): string | null; setItem(key: string, value: string): void };
}

/* Reading the property itself throws where the storage is closed off */
function stamp(value?: string): string | null {
  try {
    const { localStorage } = globalThis as Browser;
    if (value !== undefined) localStorage?.setItem(NAME, value);
    return localStorage?.getItem(NAME) ?? null;
  } catch {
    return null;
  }
}

/** Runs `refresh` unless another tab has done it while this one waited */
export async function inTurn(refresh: () => Promise<void>): Promise<void> {
  const before = stamp();
  let started = false;
  const turn = async (): Promise<void> => {
    started = true;
    if (stamp() !== before) return;
    await refresh();
    stamp(String(Date.now()));
  };

  const locks = (globalThis as Browser).navigator?.locks;
  if (!locks) return turn();
  try {
    await locks.request(NAME, turn);
  } catch (error) {
    /* A page without access to storage is refused the lock as well */
    if (started) throw error;
    await turn();
  }
}
