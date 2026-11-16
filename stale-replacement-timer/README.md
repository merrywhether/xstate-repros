# Stale replacement timer reproduction

An already queued timer notification can fire a replacement timer with the same
ID before the replacement's deadline. This is a core XState reproduction. It
uses the public `createActor`, `createMachine` and `SimulatedClock` APIs and does
not construct or send an internal timer event.

## Run

Run with Node 24 or later and npm. Verified with Node 26.13.1.

```sh
npm ci
npm test
```

The lockfile pins `xstate@6.0.0-beta.2`. Two controls pass and the same-ID
replacement test fails, so `npm test` exits nonzero as the reproduction result.

## Queue order

1. Schedule the original timer for t=100.
2. While an executable action keeps the actor's mailbox busy, queue `CANCEL`
   followed by `START` for a replacement timer.
3. Advance `SimulatedClock` to t=100 inside that action. The real native timer
   callback queues its notification behind those two events.
4. The mailbox drains `CANCEL`, `START`, then the old timer notification. The
   replacement was scheduled at t=100 and is due at t=200.

| Case | Expected before replacement deadline | Actual |
| --- | --- | --- |
| Cancel before the original callback fires, reuse ID | No expiry | No expiry |
| Original callback queued, use a different ID | No expiry | No expiry |
| Original callback queued, reuse ID | No expiry | Replacement expires at t=100 |

All cases also advance to the replacement deadline and check that exactly the
replacement event has fired. No wall-clock delays or polling are used.

The simulated clock makes a mailbox ordering deterministic. Ordinary JavaScript
timers do not interrupt a synchronous action. Asynchronous hosts can accumulate
this ordering while processing earlier work. Separately, the same failure was
confirmed with `@xstate/effect@1.0.0-beta.1` and `effect@4.1.4` by controlling its
real timer fiber with `TestClock`; the adapter is not required for the core bug.

The same three core tests also produce two passes and one failure against
`statelyai/xstate` `next` at `3f5a26e095bbcd7dbd1e182cb2c55dfca8c00f25`
(2026-11-16), whose core manifest is `6.0.0-beta.3`.
