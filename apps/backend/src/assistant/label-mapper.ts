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

/** What may not follow a match: a digit after a label ("לקוח 1" is not the start of "לקוח 10"), any letter or digit after a name. */
const LABEL_FOLLOWER = '\\p{N}';
const NAME_FOLLOWER = '\\p{L}\\p{N}';

/**
 * Every key of `replacements` in the text replaced in ONE pass, each as a whole word with at most one Hebrew
 * prefix letter in front ("ולקוח 1", "לדנה"); longer keys go first. One pass matters: what a replacement
 * inserts is never searched again, so a name that looks like a label ("לקוח 2 של עדי", "לקוח") is not
 * changed a second time. `follower` is what may not come right after the match.
 */
function replaceWords(text: string, replacements: Map<string, string>, follower: string): string {
  if (replacements.size === 0) {
    return text;
  }

  const keys = [...replacements.keys()].sort((a, b) => b.length - a.length).map(escapeRegExp);
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])([ולבהמשכ]?)(${keys.join('|')})(?![${follower}])`, 'gu');

  return text.replace(pattern, (_match, lead: string, prefix: string, key: string) => `${lead}${prefix}${replacements.get(key)}`);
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
  /** Meeting type label -> its name, to turn a meeting type label in a reply into the name. */
  private readonly meetingTypeNameByLabel = new Map<string, string>();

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

  /** A meeting type's label; remembers its name, which a reply shows in place of the label. */
  meetingTypeLabel(id: string, name: string): string {
    const label = this.labelFor('meetingType', id);
    this.meetingTypeNameByLabel.set(label, name);
    return label;
  }

  /** The real id behind a label, or null when this request never issued the label. */
  resolve(kind: LabelKind, label: string): string | null {
    return this.idByLabel.get(`${kind}:${label.trim()}`) ?? null;
  }

  /** The user's text with every known client name replaced by its label (longest names first, in one pass). */
  labelNames(text: string): string {
    return replaceWords(text, this.labelByName, NAME_FOLLOWER);
  }

  /**
   * The reply's text for the browser: appointment labels become their descriptions, then client and meeting
   * type labels become names (a description can contain a client label, so the appointments go first).
   */
  restoreNames(text: string): string {
    const names = new Map([...this.nameByLabel, ...this.meetingTypeNameByLabel]);

    return replaceWords(replaceWords(text, this.descriptionByLabel, LABEL_FOLLOWER), names, LABEL_FOLLOWER);
  }

  /** The text with every client label replaced by the client's name (appointment labels stay as they are). */
  restoreClientNames(text: string): string {
    return replaceWords(text, this.nameByLabel, LABEL_FOLLOWER);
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

  /**
   * Replaces every remembered real name in a tool result with its label (a safety net: the tools never emit
   * names). A label this request issued stays as it is even when a client's name is the same text ("תור 1"):
   * in a tool result that text IS the label, and rewriting it would hand the model another client's label.
   */
  redact(text: string): string {
    const replacements = new Map(this.labelByName);

    for (const key of this.idByLabel.keys()) {
      const label = key.slice(key.indexOf(':') + 1);
      replacements.set(label, label);
    }

    return replaceWords(text, replacements, NAME_FOLLOWER);
  }
}
