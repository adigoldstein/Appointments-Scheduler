import { LabelMapper } from './label-mapper';

/**
 * Names that are hard for the swap: they look like labels, contain each other, start with a Hebrew prefix
 * letter, hold regular-expression or replacement-pattern characters, or are very short.
 */
const NAME_SETS: Record<string, string[]> = {
  'names that look like labels': ['לקוח 1', 'לקוח 2', 'תור 1', 'סוג פגישה 1', 'לקוח'],
  'names that contain a label': ['לקוח 2 של עדי', 'לקוח של עדי', 'לקוח 1 ו-2', 'תור 2 כהן'],
  'names that contain each other': ['יוני', 'יוני כהן', 'כהן', 'יוני כהן לוי', 'בן יוני'],
  'prefix letters': ['ים', 'לוי', 'בר', 'מור', 'שיר', 'כרמל', 'הדר', 'ולד'],
  'special characters': ['A.B$', "O'Brien", 'דנה (VIP)', '$1 $& $`', 'x*y+z?', 'a|b', '[דנה]', 'back\\slash'],
  'latin, digits and symbols': ['Dana', 'Dana Cohen', '007', '٣', 'דנה-לי', 'דנה_לי', 'דנה123'],
  'twelve plain clients (לקוח 1 vs לקוח 10)': Array.from({ length: 12 }, (_, index) => `שם${index + 1}`),
};

function mapperFor(names: string[]): { mapper: LabelMapper; labels: string[] } {
  const mapper = new LabelMapper();
  const labels = names.map((name, index) => mapper.clientLabel(`id-${index}`, name));

  return { mapper, labels };
}

describe.each(Object.entries(NAME_SETS))('LabelMapper roundtrip: %s', (_title, names) => {
  it('gives every client its own label and resolves each back to the right id', () => {
    const { mapper, labels } = mapperFor(names);

    expect(new Set(labels).size).toBe(names.length);
    labels.forEach((label, index) => expect(mapper.resolve('client', label)).toBe(`id-${index}`));
  });

  it('restores every label to its own name, alone, with a prefix letter and in one sentence', () => {
    const { mapper, labels } = mapperFor(names);

    labels.forEach((label, index) => {
      expect(mapper.restoreClientNames(label)).toBe(names[index]);
      expect(mapper.restoreClientNames(`פגישה ל${label} מחר`)).toBe(`פגישה ל${names[index]} מחר`);
    });
    expect(mapper.restoreClientNames(labels.join(', '))).toBe(names.join(', '));
    expect(mapper.restoreNames(labels.join(', '))).toBe(names.join(', '));
  });

  it('restores an appointment description that holds client labels, once', () => {
    const mapper = new LabelMapper();
    const labels = names.map((name, index) => mapper.clientLabel(`id-${index}`, name));
    const appointment = mapper.appointmentLabel('ap-1', `${labels[0]}, פגישה של 30 דקות, ${labels[labels.length - 1]}`);

    expect(mapper.restoreNames(`התור ${appointment} נקבע`)).toBe(
      `התור ${names[0]}, פגישה של 30 דקות, ${names[names.length - 1]} נקבע`,
    );
  });

  it('turns the names in a Provider message into labels and back to the same message', () => {
    const { mapper } = mapperFor(names);
    const message = names.map((name) => `ל${name} יש פגישה`).join('. ');

    expect(mapper.restoreNames(mapper.labelNames(message))).toBe(message);
  });

  it('leaves no real name in what the model would see', () => {
    const { mapper } = mapperFor(names);
    const seen = mapper.labelNames(names.map((name) => `את ${name} ו`).join(' '));

    for (const name of names) {
      // A name made only of label-like text can survive as a label; every other name must be gone.
      if (!/^(לקוח|תור|סוג פגישה)( \d+)?$/.test(name)) {
        expect(seen).not.toContain(name);
      }
    }
  });

  it('keeps a tool result valid JSON after the safety-net redaction', () => {
    const { mapper } = mapperFor(names);
    const result = JSON.stringify({ clients: names.map((name, index) => ({ label: mapper.labelFor('client', `id-${index}`), note: name })) });

    expect(() => JSON.parse(mapper.redact(result))).not.toThrow();
  });
});

describe('LabelMapper roundtrip: more than one request-wide hazard', () => {
  it('does not confuse לקוח 1 with לקוח 10 or לקוח 11 in either direction', () => {
    const { mapper, labels } = mapperFor(NAME_SETS['twelve plain clients (לקוח 1 vs לקוח 10)']);

    expect(labels[0]).toBe('לקוח 1');
    expect(labels[9]).toBe('לקוח 10');
    expect(mapper.restoreNames('לקוח 10 ולקוח 1 ולקוח 11')).toBe('שם10 ושם1 ושם11');
    expect(mapper.labelNames('שם10 ושם1')).toBe('לקוח 10 ולקוח 1');
  });

  it('keeps two clients with the same name apart when restoring, and sends a name to one of them', () => {
    const { mapper } = mapperFor(['דנה כהן', 'דנה כהן']);

    expect(mapper.restoreNames('לקוח 1 ולקוח 2')).toBe('דנה כהן ודנה כהן');
    expect(['לקוח 1', 'לקוח 2']).toContain(mapper.labelNames('דנה כהן'));
  });

  it('turns a meeting type label in a reply into the type name, even when a client has the same name as a label', () => {
    const mapper = new LabelMapper();
    mapper.clientLabel('c1', 'סוג פגישה 1');
    const thirty = mapper.meetingTypeLabel('m1', 'פגישה של 30 דקות');
    const sixty = mapper.meetingTypeLabel('m2', 'פגישה של 60 דקות');

    expect(thirty).toBe('סוג פגישה 1');
    expect(mapper.restoreNames(`${thirty} או ${sixty}, ולקוח 1`)).toBe('פגישה של 30 דקות או פגישה של 60 דקות, וסוג פגישה 1');
  });

  it('does not change a client label inside a longer label of another kind', () => {
    const mapper = new LabelMapper();
    mapper.clientLabel('c1', 'דנה');
    mapper.labelFor('meetingType', 'm1');
    mapper.appointmentLabel('a1', 'פגישה');

    expect(mapper.restoreNames('סוג פגישה 1, תור 1, לקוח 1')).toBe('סוג פגישה 1, פגישה, דנה');
  });
});
