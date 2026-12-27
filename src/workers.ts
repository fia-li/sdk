/*
 * On Cloudflare Workers one request may not wait for a fetch another request started: it would hang.
 * Work shared between parallel calls everywhere else has to be done by each of them there.
 */
export function onWorkers(): boolean {
  return (globalThis as { navigator?: { userAgent?: string } }).navigator?.userAgent === 'Cloudflare-Workers';
}
