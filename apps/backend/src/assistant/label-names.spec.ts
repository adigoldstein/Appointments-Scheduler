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

  it('turns an appointment label in a reply into its description, with the client name in it', () => {
    const mapper = new LabelMapper();
    const client = mapper.clientLabel('id-a', 'עדי בדיקה לקוח!');
    mapper.appointmentLabel('ap-1', `${client}, פגישה של 30 דקות, יום חמישי 10.12 10:30`);

    expect(mapper.restoreNames('התור תור 1 נקבע')).toBe('התור עדי בדיקה לקוח!, פגישה של 30 דקות, יום חמישי 10.12 10:30 נקבע');
  });

  it('never matches "תור 1" inside "תור 10"', () => {
    const mapper = new LabelMapper();
    for (let index = 1; index <= 10; index += 1) {
      mapper.appointmentLabel(`ap-${index}`, `פגישה ${index}`);
    }

    expect(mapper.restoreNames('תור 1 ותור 10')).toBe('פגישה 1 ופגישה 10');
  });

  it('leaves a reply alone when it has no client label', () => {
    const mapper = new LabelMapper();
    mapper.clientLabel('id-a', 'דנה כהן');

    expect(mapper.restoreNames('נמצאו 2 תורים')).toBe('נמצאו 2 תורים');
  });

  it('restores each label once, even when a name contains text that looks like another label', () => {
    const mapper = new LabelMapper();
    mapper.clientLabel('id-a', 'לקוח 2 של עדי');
    mapper.clientLabel('id-b', 'לקוח של עדי');

    expect(mapper.restoreClientNames('לקוח 1, לקוח 2')).toBe('לקוח 2 של עדי, לקוח של עדי');
    expect(mapper.restoreNames('לקוח 1, לקוח 2')).toBe('לקוח 2 של עדי, לקוח של עדי');
  });
});
