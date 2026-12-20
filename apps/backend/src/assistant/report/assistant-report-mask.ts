import { mapStrings } from '../assistant-trace-build';
import type { TraceLabel, TraceMessage, TraceRound } from '../assistant-trace.types';
import type { ReportItem, ReportSibling } from './assistant-report.types';

/** Hebrew one-letter prefixes that stick to a name ("ליוני", "ושל..."): up to two may come before it. */
const PREFIX_LETTERS = 'והבכלמש';

/** What replaces a client name that no label of the request covers (it was named in another request of the chat). */
const UNLABELED = '[שם לקוח]';

/** A client name and the text that replaces it. */
type NamePair = [name: string, replacement: string];

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, (character) => `\\${character}`);
}

function pairsOf(labels: Record<string, TraceLabel>): NamePair[] {
  return Object.entries(labels).flatMap(([label, { name }]): NamePair[] => (name ? [[name, label]] : []));
}

/** The client names that any request of the conversation labelled. */
export function conversationClientNames(siblings: ReportSibling[]): string[] {
  return [...new Set(siblings.flatMap((sibling) => pairsOf(sibling.labels).map(([name]) => name)))];
}

/** The request's own labels, then every other known name of the chat as UNLABELED. */
function pairsWith(labels: Record<string, TraceLabel>, conversationNames: string[]): NamePair[] {
  const own = pairsOf(labels);
  const known = new Set(own.map(([name]) => name));

  return [...own, ...conversationNames.filter((name) => !known.has(name)).map((name): NamePair => [name, UNLABELED])];
}

function maskPairs(text: string, pairs: NamePair[]): string {
  let result = text;

  for (const [name, replacement] of [...pairs].sort((a, b) => b[0].length - a[0].length)) {
    const word = new RegExp(`(^|[^\\p{L}])([${PREFIX_LETTERS}]{0,2})${escapeRegExp(name)}(?![\\p{L}])`, 'gu');
    result = result.replace(word, (_match, lead: string, prefix: string) => `${lead}${prefix}${replacement}`);
  }

  return result;
}

/**
 * The text with every client name of `labels` replaced by its label ("לקוח 1"), so the report holds what
 * the model saw. A name matches as a whole word, with up to two Hebrew prefix letters in front of it;
 * longer names go first so "יוני כהן" is not cut at "יוני".
 */
export function maskNames(text: string, labels: Record<string, TraceLabel>): string {
  return maskPairs(text, pairsOf(labels));
}

/**
 * A rated request with every name replaced by its label: messages, rounds (tool input and results), reply, comment.
 * A name from an earlier turn may have no label in this request: `conversationNames` (the names the chat's other
 * requests labelled) covers it, and it is masked as "[שם לקוח]".
 */
export function maskItem(item: ReportItem, conversationNames: string[] = []): ReportItem {
  const pairs = pairsWith(item.trace.labels, conversationNames);
  const mask = (text: string): string => maskPairs(text, pairs);

  return {
    ...item,
    comment: item.comment === null ? null : mask(item.comment),
    trace: {
      ...item.trace,
      messages: mapStrings(item.trace.messages, mask) as TraceMessage[],
      rounds: mapStrings(item.trace.rounds, mask) as TraceRound[],
      reply: item.trace.reply === null ? null : mask(item.trace.reply),
    },
  };
}

/** The other requests of a conversation, each masked by its own labels, then by the chat's other names. */
export function maskSiblings(siblings: ReportSibling[]): ReportSibling[] {
  const names = conversationClientNames(siblings);

  return siblings.map((sibling) => ({
    ...sibling,
    lastUserText: maskPairs(sibling.lastUserText, pairsWith(sibling.labels, names)),
  }));
}
