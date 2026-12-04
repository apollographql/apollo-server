import plugin from '../ApolloServerPluginResponseCache.js';
import { describe, it, expect } from 'vitest';

describe('Response cache plugin', () => {
  it('will instantiate when not called with options', () => {
    expect(plugin()).toHaveProperty('requestDidStart');
  });
});
