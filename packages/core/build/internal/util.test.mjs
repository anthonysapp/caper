import { expect, it, vi } from 'vitest';
import { logger } from './util.mjs';

it('prints warnings and errors, and keeps progress notes quiet', () => {
  const spies = ['log', 'warn', 'error'].map((method) => vi.spyOn(console, method).mockImplementation(() => {}));
  try {
    logger.info('progress');
    logger.warn('careful');
    logger.error('broken');
    expect(spies.map((spy) => spy.mock.calls.length)).toEqual([0, 1, 1]);
  } finally {
    spies.forEach((spy) => spy.mockRestore());
  }
});
