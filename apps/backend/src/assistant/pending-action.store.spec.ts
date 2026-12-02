import { PENDING_ACTION_TTL_MS, PendingActionStore } from './pending-action.store';
import { PendingActionData } from './pending-action.types';

describe('PendingActionStore', () => {
  const start = new Date('2026-12-02T10:00:00Z');
  const after = (ms: number) => new Date(start.getTime() + ms);
  const data: PendingActionData = { kind: 'cancel', appointmentId: 'a1' };
  const preview = {
    kind: 'cancel' as const,
    date: '2026-12-10',
    start: '10:00',
    meetingType: 'x',
    otherDetails: { weekday: 'רביעי', end: '11:00', lengthMinutes: 60 },
  };

  it('stores an action with its owner, data, a 5-minute expiry and the id in the preview', () => {
    const store = new PendingActionStore();
    const action = store.create('u1', data, preview, start);

    expect(action.userId).toBe('u1');
    expect(action.data).toEqual(data);
    expect(action.preview.actionId).toBe(action.id);
    expect(action.expiresAt.getTime() - action.createdAt.getTime()).toBe(PENDING_ACTION_TTL_MS);
    expect(PENDING_ACTION_TTL_MS).toBe(5 * 60 * 1000);
    expect(store.lookup(action.id, 'u1', after(1000)).state).toBe('ready');
  });

  it('expires after the TTL (410 side) and still answers for the owner', () => {
    const store = new PendingActionStore(1000);
    const action = store.create('u1', data, preview, start);

    expect(store.lookup(action.id, 'u1', after(999)).state).toBe('ready');
    expect(store.lookup(action.id, 'u1', after(1000))).toEqual({ state: 'gone', reason: 'expired' });
    expect(store.claim(action.id, 'u1', after(5000))).toEqual({ state: 'gone', reason: 'expired' });
  });

  it('is single use: a claimed action is gone, also while the write is still running', () => {
    const store = new PendingActionStore();
    const action = store.create('u1', data, preview, start);

    expect(store.claim(action.id, 'u1', after(1)).state).toBe('ready');
    expect(store.claim(action.id, 'u1', after(2))).toEqual({ state: 'gone', reason: 'used' });
    store.markUsed(action);
    expect(store.claim(action.id, 'u1', after(3))).toEqual({ state: 'gone', reason: 'used' });
  });

  it('can be released after a refused write and claimed again', () => {
    const store = new PendingActionStore();
    const action = store.create('u1', data, preview, start);

    store.claim(action.id, 'u1', after(1));
    store.release(action);
    expect(store.claim(action.id, 'u1', after(2)).state).toBe('ready');
  });

  it('treats another user and an unknown id the same (missing), and never lets another user discard', () => {
    const store = new PendingActionStore();
    const action = store.create('u1', data, preview, start);

    expect(store.lookup(action.id, 'u2', after(1))).toEqual({ state: 'missing' });
    expect(store.lookup('nope', 'u1', after(1))).toEqual({ state: 'missing' });
    expect(store.claim(action.id, 'u2', after(1))).toEqual({ state: 'missing' });
    expect(store.discard(action.id, 'u2', after(1))).toEqual({ state: 'missing' });
    expect(store.lookup(action.id, 'u1', after(1)).state).toBe('ready');
  });

  it('discards once; a discarded action cannot be confirmed or discarded again', () => {
    const store = new PendingActionStore();
    const action = store.create('u1', data, preview, start);

    expect(store.discard(action.id, 'u1', after(1)).state).toBe('ready');
    expect(store.claim(action.id, 'u1', after(2))).toEqual({ state: 'gone', reason: 'discarded' });
    expect(store.discard(action.id, 'u1', after(3))).toEqual({ state: 'gone', reason: 'discarded' });
  });

  it('drops entries long after they expired', () => {
    const store = new PendingActionStore(1000);
    const old = store.create('u1', data, preview, start);

    store.create('u1', data, preview, after(60 * 60 * 1000));
    expect(store.lookup(old.id, 'u1', after(60 * 60 * 1000))).toEqual({ state: 'missing' });
  });
});
