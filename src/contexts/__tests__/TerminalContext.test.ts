import { describe, test, expect, beforeEach } from 'bun:test';
import { createMockEmulator, type MockEmulator } from './mock-emulator';
import { createTerminalManager, type TerminalManager } from '../TerminalContext';

describe('TerminalContext', () => {
  let mockEmulators: Map<string, MockEmulator>;
  let manager: TerminalManager;

  beforeEach(() => {
    mockEmulators = new Map();
    manager = createTerminalManager((agentId) => mockEmulators.get(agentId));
  });

  describe('multiple agents', () => {
    test('registers multiple agents independently', async () => {
      const mock1 = createMockEmulator();
      const mock2 = createMockEmulator();
      mockEmulators.set('agent-1', mock1);
      mockEmulators.set('agent-2', mock2);

      manager.registerAgent('agent-1');
      manager.registerAgent('agent-2');

      // Both start at version 0
      expect(manager.getAgentVersion('agent-1')).toBe(0);
      expect(manager.getAgentVersion('agent-2')).toBe(0);

      // Trigger update on agent-1 only
      mock1.triggerUpdate();

      // Wait for macrotask coalescing to resolve
      await new Promise((r) => setTimeout(r, 10));

      // agent-1 version bumped, agent-2 unchanged
      expect(manager.getAgentVersion('agent-1')).toBe(1);
      expect(manager.getAgentVersion('agent-2')).toBe(0);
    });
  });

  describe('scroll persistence', () => {
    test('scroll state persists across register/access cycles', () => {
      const mock = createMockEmulator();
      mock.setScrollbackLength(100);
      mockEmulators.set('agent-1', mock);
      manager.registerAgent('agent-1');

      // Set scroll offset to 5
      manager.setScrollOffset('agent-1', 5);

      // Read scroll state back
      const scroll = manager.getScrollState('agent-1');
      expect(scroll.viewportOffset).toBe(5);
      expect(scroll.isAtBottom).toBe(false);
    });

    test('scroll offset clamps to scrollback bounds', () => {
      const mock = createMockEmulator();
      mockEmulators.set('agent-1', mock);
      manager.registerAgent('agent-1');

      // Mock has scrollbackLength=0
      // Try to set offset to 100 -- should clamp to 0
      manager.setScrollOffset('agent-1', 100);

      const scroll = manager.getScrollState('agent-1');
      expect(scroll.viewportOffset).toBe(0);
    });

    test('scrollToBottom resets offset and sets isAtBottom', () => {
      const mock = createMockEmulator();
      mock.setScrollbackLength(100);
      mockEmulators.set('agent-1', mock);
      manager.registerAgent('agent-1');

      // Set offset to 5 first (scrollback is 100, so it won't clamp)
      manager.setScrollOffset('agent-1', 5);
      expect(manager.getScrollState('agent-1').viewportOffset).toBe(5);
      expect(manager.getScrollState('agent-1').isAtBottom).toBe(false);

      // Now scroll to bottom
      manager.scrollToBottom('agent-1');

      const scroll = manager.getScrollState('agent-1');
      expect(scroll.viewportOffset).toBe(0);
      expect(scroll.isAtBottom).toBe(true);
    });
  });

  describe('cleanup', () => {
    test('unregister removes onUpdate subscription', () => {
      const mock = createMockEmulator();
      mockEmulators.set('agent-1', mock);

      manager.registerAgent('agent-1');
      expect(mock.listenerCount()).toBe(1);

      manager.unregisterAgent('agent-1');
      expect(mock.listenerCount()).toBe(0);
    });

    test('unregister is safe to call multiple times', () => {
      const mock = createMockEmulator();
      mockEmulators.set('agent-1', mock);

      manager.registerAgent('agent-1');
      manager.unregisterAgent('agent-1');
      // Should not throw
      manager.unregisterAgent('agent-1');
    });
  });

  describe('context access', () => {
    test('getEmulator returns emulator for registered agent', () => {
      const mock = createMockEmulator();
      mockEmulators.set('agent-1', mock);
      manager.registerAgent('agent-1');

      expect(manager.getEmulator('agent-1')).toBe(mock);
    });

    test('getEmulator returns null for unregistered agent', () => {
      expect(manager.getEmulator('unknown-agent')).toBeNull();
    });
  });

  describe('update coalescing', () => {
    test('multiple rapid updates coalesce into one version bump', async () => {
      const mock = createMockEmulator();
      mockEmulators.set('agent-1', mock);
      manager.registerAgent('agent-1');

      // Trigger 5 updates synchronously
      mock.triggerUpdate();
      mock.triggerUpdate();
      mock.triggerUpdate();
      mock.triggerUpdate();
      mock.triggerUpdate();

      // Wait for setTimeout(0) to resolve
      await new Promise((r) => setTimeout(r, 10));

      // Version should be 1, not 5
      expect(manager.getAgentVersion('agent-1')).toBe(1);
    });
  });
});
