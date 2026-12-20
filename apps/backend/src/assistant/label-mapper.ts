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

/** Escapes a string for use inside a regular expression. */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * A name as a whole word, with at most one Hebrew prefix letter in front of it ("ודנה", "לדנה"). The
 * match may not be part of a longer word. Groups: the character before the word, and the prefix.
 */
function nameWithPrefix(name: string): RegExp {
  return new RegExp(`(^|[^\\p{L}\\p{N}])([ולבהמשכ]?)${escapeRegExp(name)}(?![\\p{L}\\p{N}])`, 'gu');
}

/**
 * A label as a whole word, with at most one Hebrew prefix letter ("ולקוח 1", "לתור 2"). "לקוח 1" is not
 * the start of "לקוח 10". Groups: the character before the word, and the prefix.
 */
function labelWord(label: string): RegExp {
  return new RegExp(`(^|[^\\p{L}\\p{N}])([ולבהמשכ]?)${escapeRegExp(label)}(?![\\p{N}])`, 'gu');
}

/**
 * One request's private naming (decision 1). Real ids never reach the model: a tool result carries
 * stable labels ("לקוח 1", "סוג פגישה 2", "תור 3") and when the model passes a label back, the server
 * converts it to the real id before any service runs. Client names follow the same rule: the names in
 * the user's messages become labels before the model sees them, and the labels in the reply become
 * names again before the browser sees them. An appointment label in a reply becomes the appointment's
 * description, so "תור N" never reaches the user. Lives for one request only.
 */
export class LabelMapper {
  private readonly idByLabel = new Map<string, string>();
  private readonly labelById = new Map<string, string>();
  private readonly counters: Record<LabelKind, number> = { client: 0, meetingType: 0, appointment: 0 };
  /** Client display name -> its label, to turn names in a message into labels. */
  private readonly labelByName = new Map<string, string>();
  /** Client label -> its display name, to turn labels in a reply back into names. */
  private readonly nameByLabel = new Map<string, string>();
  /** Appointment label -> its description, to turn an appointment label in a reply into the appointment. */
  private readonly descriptionByLabel = new Map<string, string>();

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

  /** A client's label; remembers the display name, for both directions of the name swap. */
  clientLabel(id: string, displayName: string): string {
    const label = this.labelFor('client', id);
    const name = displayName.trim();

    if (name.length > 0) {
      this.labelByName.set(name, label);
      this.nameByLabel.set(label, name);
    }

    return label;
  }

  /** An appointment's label; remembers its description, which a reply shows in place of the label. */
  appointmentLabel(id: string, description: string): string {
    const label = this.labelFor('appointment', id);
    this.descriptionByLabel.set(label, description);
    return label;
  }

  /** The real id behind a label, or null when this request never issued the label. */
  resolve(kind: LabelKind, label: string): string | null {
    return this.idByLabel.get(`${kind}:${label.trim()}`) ?? null;
  }

  /** The user's text with every known client name replaced by its label (longest names first). */
  labelNames(text: string): string {
    let result = text;

    for (const [name, label] of [...this.labelByName.entries()].sort((a, b) => b[0].length - a[0].length)) {
      result = result.replace(nameWithPrefix(name), (_match, lead: string, prefix: string) => `${lead}${prefix}${label}`);
    }

    return result;
  }

  /**
   * The reply's text for the browser: appointment labels become their descriptions, then client labels
   * become names (a description can contain a client label, so the appointments go first).
   */
  restoreNames(text: string): string {
    let result = text;

    for (const [label, description] of this.descriptionByLabel) {
      result = result.replace(labelWord(label), (_match, lead: string, prefix: string) => `${lead}${prefix}${description}`);
    }

    return this.restoreClientNames(result);
  }

  /** The text with every client label replaced by the client's name (appointment labels stay as they are). */
  restoreClientNames(text: string): string {
    let result = text;

    for (const [label, name] of [...this.nameByLabel.entries()].sort((a, b) => b[0].length - a[0].length)) {
      result = result.replace(labelWord(label), (_match, lead: string, prefix: string) => `${lead}${prefix}${name}`);
    }

    return result;
  }

  /** Every label this request issued and what it stood for (`name` for clients only). Written to the request's trace. */
  snapshot(): Record<string, { kind: LabelKind; id: string; name?: string }> {
    const labels: Record<string, { kind: LabelKind; id: string; name?: string }> = {};

    for (const [key, id] of this.idByLabel) {
      const separator = key.indexOf(':');
      const kind = key.slice(0, separator) as LabelKind;
      const label = key.slice(separator + 1);
      const name = kind === 'client' ? this.nameByLabel.get(label) : undefined;
      labels[label] = name === undefined ? { kind, id } : { kind, id, name };
    }

    return labels;
  }

  /** Replaces every remembered real name in a tool result with its label (a safety net: the tools never emit names). */
  redact(text: string): string {
    return this.labelNames(text);
  }
}
