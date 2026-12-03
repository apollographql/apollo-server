import type { Logger } from '@apollo/utils.logger';
import { vi, type Mock } from 'vitest';

export type MockLogger = { [K in keyof Logger]: Mock<Logger[K]> };

export function mockLogger(): MockLogger {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
}
