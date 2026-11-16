import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createActor, createMachine, SimulatedClock } from 'xstate';

function run(replacementId, fireWhileQueued) {
  const clock = new SimulatedClock();
  let actor;
  const machine = createMachine({
    context: { expired: [] },
    on: {
      START: ({ event }, enq) => {
        enq.raise(
          { type: 'EXPIRE', label: event.label },
          { id: event.id, delay: 100 }
        );
      },
      CANCEL: (_, enq) => enq.cancel('shared'),
      EXPIRE: ({ context, event }) => ({
        context: { expired: [...context.expired, event.label] }
      }),
      REPLACE: (_, enq) => enq(() => {
        // A running action keeps the actor's mailbox busy. The real native
        // scheduler callback queues its notification behind these two sends.
        actor.send({ type: 'CANCEL' });
        actor.send({ type: 'START', id: replacementId, label: 'replacement' });
        if (fireWhileQueued) clock.increment(100);
      })
    }
  });
  actor = createActor(machine, { clock }).start();
  try {
    actor.send({ type: 'START', id: 'shared', label: 'original' });
    actor.send({ type: 'REPLACE' });
    const beforeDeadline = [...actor.getSnapshot().context.expired];
    clock.increment(99);
    assert.deepEqual(actor.getSnapshot().context.expired, beforeDeadline);
    clock.increment(1);
    assert.deepEqual(actor.getSnapshot().context.expired, ['replacement']);
    return beforeDeadline;
  } finally {
    actor.stop();
  }
}

test('control: cancelling before firing permits reuse of the id', () => {
  assert.deepEqual(run('shared', false), []);
});

test('control: a queued notification cannot fire a different id', () => {
  assert.deepEqual(run('different', true), []);
});

test('a queued notification must not fire a replacement with the same id', () => {
  assert.deepEqual(run('shared', true), [],
    'the replacement fired at t=100, before its own t=200 deadline');
});
