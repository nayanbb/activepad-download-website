/**
 * Serialized script execution queue for Adsterra `atOptions` display banners.
 *
 * Adsterra banner scripts read the global `window.atOptions` object synchronously
 * upon execution and attach their iframe adjacent to `document.currentScript`.
 * Loading multiple `atOptions` banners concurrently creates a race condition
 * where a later banner overwrites `window.atOptions` before an earlier banner's
 * script finishes downloading.
 *
 * Enqueueing each banner strictly one-at-a-time guarantees isolated options,
 * clean DOM mounting inside the targeted container, and resilient fallback if
 * an individual ad request is blocked or fails.
 */

export interface AdsterraAtOptions {
  key: string;
  format: "iframe";
  height: number;
  width: number;
  params: Record<string, unknown>;
}

declare global {
  interface Window {
    atOptions?: AdsterraAtOptions;
    __activepadSocialBarLoaded?: boolean;
  }
}

let pendingBannerQueue: Promise<void> = Promise.resolve();

/**
 * Schedules a banner initialization task to execute sequentially after all
 * previously queued banner scripts finish loading or failing.
 */
export function enqueueAdsterraBanner(task: () => Promise<void>): Promise<void> {
  const nextTask = pendingBannerQueue.then(task, task);
  pendingBannerQueue = nextTask.catch(() => {});
  return nextTask;
}
