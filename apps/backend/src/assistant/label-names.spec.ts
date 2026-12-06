import { LabelMapper } from './label-mapper';

describe('LabelMapper: client names in both directions', () => {
  it('turns a name in a message into its label, as a whole name only', () => {
    const mapper = new LabelMapper();
    mapper.clientLabel('id-a', 'עדי בדיקה לקוח');

    expect(mapper.labelNames('תקבע תור ל-עדי בדיקה לקוח מחר')).toBe('תקבע תור ל-לקוח 1 מחר');
    // Part of a longer word is not the name.
    expect(mapper.labelNames('עדי בדיקה לקוחות')).toBe('עדי בדיקה לקוחות');
  });

  it('replaces the longer of two overlapping names first', () => {
    const mapper = new LabelMapper();
    mapper.clientLabel('id-a', 'דנה');
    mapper.clientLabel('id-b', 'דנה כהן');

    expect(mapper.labelNames('דנה כהן ודנה')).toBe('לקוח 2 ולקוח 1');
  });

  it('turns a label in a reply back into its name, and "לקוח 1" never matches inside "לקוח 10"', () => {
    const mapper = new LabelMapper();
    for (let index = 1; index <= 10; index += 1) {
      mapper.clientLabel(`id-${index}`, `שם ${index}`);
    }

    expect(mapper.restoreNames('לקוח 1 ו-לקוח 10')).toBe('שם 1 ו-שם 10');
  });

  it('leaves a reply alone when it has no client label', () => {
    const mapper = new LabelMapper();
    mapper.clientLabel('id-a', 'דנה כהן');

    expect(mapper.restoreNames('נמצאו 2 תורים')).toBe('נמצאו 2 תורים');
  });
});
