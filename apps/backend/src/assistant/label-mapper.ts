export type LabelKind = 'client' | 'meetingType' | 'appointment';

const PREFIXES: Record<LabelKind, string> = {
  client: 'לקוח',
  meetingType: 'סוג פגישה',
  appointment: 'תור',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function looksLikeId(value: string): boolean {
  return UUID.test(value);
}

/**
 * One request's private naming (decision 1). Real names and ids never reach the model: a tool
 * result carries stable labels ("לקוח 1", "סוג פגישה 2") and when the model passes a label back,
 * the server converts it to the real id before any service runs. A label this request has not
 * issued is unknown. Lives for one request only; nothing is stored.
 */
export class LabelMapper {
  private readonly idByLabel = new Map<string, string>();
  private readonly labelById = new Map<string, string>();
  private readonly counters: Record<LabelKind, number> = { client: 0, meetingType: 0, appointment: 0 };
  /** Display names to scrub from anything that is about to leave for the model. */
  private readonly names = new Map<string, string>();

  /** The label for a real id: the same id always gets the same label within this request. */
  labelFor(kind: LabelKind, id: string): string {
    const key = `${kind}:${id}`;
    const known = this.labelById.get(key);

    if (known) {
      return known;
    }

    this.counters[kind] += 1;
    const label = `${PREFIXES[kind]} ${this.counters[kind]}`;
    this.labelById.set(key, label);
    this.idByLabel.set(`${kind}:${label}`, id);
    return label;
  }

  /** A client's label; remembers the display name so `redact` can strip it from any text. */
  clientLabel(id: string, displayName: string): string {
    const label = this.labelFor('client', id);

    if (displayName.trim().length > 0) {
      this.names.set(displayName.trim(), label);
    }

    return label;
  }

  /** The real id behind a label, or null when this request never issued the label. */
  resolve(kind: LabelKind, label: string): string | null {
    return this.idByLabel.get(`${kind}:${label.trim()}`) ?? null;
  }

  /** Replaces every remembered real name in the text with its label (a safety net, the tools never emit names). */
  redact(text: string): string {
    let result = text;
    const longestFirst = [...this.names.entries()].sort((a, b) => b[0].length - a[0].length);

    for (const [name, label] of longestFirst) {
      result = result.split(name).join(label);
    }

    return result;
  }
}
