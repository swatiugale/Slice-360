import { test as base, expect } from '@playwright/test';
import { Slice } from './slice';

export const test = base.extend<{ slice: Slice }>({
  slice: async ({ page }, use, testInfo) => {
    const slice = new Slice(page);
    await use(slice);
    if (slice.writes.length) {
      await testInfo.attach('non-GET requests made by the app', { body: slice.writes.join('\n'), contentType: 'text/plain' });
    }
  },
});

export { expect };

/** Adds a short result note (shown in the HTML report and in results/results.csv). */
export function note(text: string) {
  test.info().annotations.push({ type: 'note', description: text });
}

/** Marks a check that needs a person (e.g. listening to audio) – reported as "Manual check". */
export function manual(reason: string) {
  test.info().annotations.push({ type: 'manual', description: reason });
  test.skip(true, 'Manual check: ' + reason);
}

/** Marks a check that is not run on purpose (would change data, needs access, …) – reported as "Not run". */
export function notRun(reason: string) {
  test.skip(true, reason);
}
