import { ConfirmedOutcomeStore, OUTCOME_TTL_MS } from './confirmed-outcome.store';

describe('ConfirmedOutcomeStore', () => {
  const t0 = new Date('2026-12-02T10:00:00Z');
  const outcome = { result: 'booked' as const, kind: 'booking' as const, date: '2026-12-10', start: '10:00', meetingType: 'x' };

  it('keeps outcomes per user, oldest first, and expires them', () => {
    const store = new ConfirmedOutcomeStore();
    store.record('u1', outcome, t0);
    store.record('u1', { ...outcome, result: 'cancelled', kind: 'cancel' }, new Date(t0.getTime() + 1000));

    expect(store.recent('u1', t0).map((o) => o.result)).toEqual(['booked', 'cancelled']);
    expect(store.recent('u2', t0)).toEqual([]);
    expect(store.recent('u1', new Date(t0.getTime() + OUTCOME_TTL_MS)).map((o) => o.result)).toEqual(['cancelled']);
    expect(store.recent('u1', new Date(t0.getTime() + OUTCOME_TTL_MS + 1000))).toEqual([]);
  });

  it('keeps at most the newest 10', () => {
    const store = new ConfirmedOutcomeStore();
    for (let i = 0; i < 12; i += 1) {
      store.record('u1', { ...outcome, start: `${10 + (i % 10)}:00` }, new Date(t0.getTime() + i));
    }

    expect(store.recent('u1', t0)).toHaveLength(10);
  });
});
