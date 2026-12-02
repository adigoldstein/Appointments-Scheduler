import { LabelMapper } from './label-mapper';

describe('LabelMapper', () => {
  it('gives stable labels within a request and converts a label back to the right id', () => {
    const mapper = new LabelMapper();
    const first = mapper.clientLabel('id-a', 'דנה כהן');
    const second = mapper.clientLabel('id-b', 'רן לוי');

    expect(first).toBe('לקוח 1');
    expect(second).toBe('לקוח 2');
    expect(mapper.clientLabel('id-a', 'דנה כהן')).toBe('לקוח 1');
    expect(mapper.resolve('client', 'לקוח 1')).toBe('id-a');
    expect(mapper.resolve('client', 'לקוח 2')).toBe('id-b');
  });

  it('refuses a label it did not issue, and a label of another kind', () => {
    const mapper = new LabelMapper();
    mapper.clientLabel('id-a', 'דנה כהן');

    expect(mapper.resolve('client', 'לקוח 7')).toBeNull();
    expect(mapper.resolve('meetingType', 'לקוח 1')).toBeNull();
    expect(mapper.resolve('client', 'id-a')).toBeNull();
  });

  it('counts each kind on its own', () => {
    const mapper = new LabelMapper();

    expect(mapper.labelFor('meetingType', 'm1')).toBe('סוג פגישה 1');
    expect(mapper.labelFor('appointment', 'p1')).toBe('תור 1');
    expect(mapper.labelFor('meetingType', 'm2')).toBe('סוג פגישה 2');
  });

  it('keeps no state between mappers (a new request starts empty)', () => {
    const one = new LabelMapper();
    one.clientLabel('id-a', 'דנה כהן');

    expect(new LabelMapper().resolve('client', 'לקוח 1')).toBeNull();
  });

  it('redacts real names, longest first, and never shows a name it was not told about', () => {
    const mapper = new LabelMapper();
    mapper.clientLabel('id-a', 'דנה');
    mapper.clientLabel('id-b', 'דנה כהן');

    expect(mapper.redact('התור של דנה כהן ושל דנה')).toBe('התור של לקוח 2 ושל לקוח 1');
    expect(mapper.redact('רן לוי')).toBe('רן לוי');
  });
});
