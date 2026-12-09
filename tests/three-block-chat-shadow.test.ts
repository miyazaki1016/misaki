import assert from 'node:assert/strict';
import test from 'node:test';
import { scheduleChatShadow } from '../lib/three-block/chat-shadow.ts';

test('chat shadow is opt-in and cannot change the visible response', async (t) => {
  const log = t.mock.method(console, 'info', () => {});
  const warn = t.mock.method(console, 'warn', () => {});
  const background: Array<() => Promise<void>> = [];
  const completeTurn = (enabled: boolean, schedule = (task: () => Promise<void>) => { background.push(task); }) => {
    scheduleChatShadow(enabled, 'verified-user', 'request-id', schedule);
    return Response.json({ reply: '実際の返信' });
  };
  const baseline = await completeTurn(false).text();
  assert.equal(background.length, 0);
  assert.equal(await completeTurn(true).text(), baseline);
  assert.equal(background.length, 1);
  assert.equal(log.mock.callCount(), 0);
  await background[0]();
  assert.deepEqual(log.mock.calls[0].arguments, ['three-block shadow result', 'sent']);

  assert.equal(await completeTurn(true, () => { throw new Error('scheduler unavailable'); }).text(), baseline);
  assert.equal(warn.mock.callCount(), 1);
});
