import { describe, expect, it } from 'vitest';
import { isFirebaseClientConfigured } from './firebase';

describe('firebase client config', () => {
  it('reports configuration status as a boolean without throwing', () => {
    expect(typeof isFirebaseClientConfigured).toBe('boolean');
  });
});
