import { describe, expect, it } from 'bun:test';
import { getCachedRGBA, BLACK, WHITE } from '../rgba-cache';

describe('RGBA cache', () => {
  it('getCachedRGBA(0, 0, 0) returns BLACK constant (same reference)', () => {
    const result = getCachedRGBA(0, 0, 0);
    expect(result).toBe(BLACK);
  });

  it('getCachedRGBA(255, 255, 255) returns WHITE constant (same reference)', () => {
    const result = getCachedRGBA(255, 255, 255);
    expect(result).toBe(WHITE);
  });

  it('getCachedRGBA returns same object reference on repeated calls with same args', () => {
    const first = getCachedRGBA(100, 50, 200);
    const second = getCachedRGBA(100, 50, 200);
    expect(first).toBe(second);
  });

  it('getCachedRGBA with different args returns different objects', () => {
    const a = getCachedRGBA(10, 20, 30);
    const b = getCachedRGBA(30, 20, 10);
    expect(a).not.toBe(b);
  });

  it('handles edge values: getCachedRGBA(128, 0, 255)', () => {
    const result = getCachedRGBA(128, 0, 255);
    expect(result).toBeDefined();
    // Same reference on second call
    const again = getCachedRGBA(128, 0, 255);
    expect(result).toBe(again);
  });
});
