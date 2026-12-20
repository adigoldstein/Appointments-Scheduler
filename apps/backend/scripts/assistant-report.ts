/**
 * Writes a Markdown report of the rated assistant requests (a dislike with its full trace by default),
 * to hand to a model: "what do we need to fix?". Read-only. Client names are masked with the labels
 * the model saw unless --real-names is given.
 *
 *   npm run assistant:report -- [--rating dislike|like|all] [--since 30d|12h] [--limit 50] [--real-names] [--out file.md]
 */
import 'reflect-metadata';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ASSISTANT_FEEDBACK_RATINGS, type AssistantFeedbackRating } from '@app/shared/types';
import { renderReport } from '../src/assistant/report/assistant-report-format';
import type { ReportItem, ReportSibling, ReportTrace } from '../src/assistant/report/assistant-report.types';
import dataSource from '../src/database/data-source';

const USAGE =
  'Usage: npm run assistant:report -- [--rating dislike|like|all] [--since 30d|12h] [--limit 50] [--real-names] [--out file.md]';

interface Args {
  rating: AssistantFeedbackRating | 'all';
  since: string;
  limit: number;
  realNames: boolean;
  out: string | null;
}

function fail(message: string): never {
  throw new Error(`${message}\n${USAGE}`);
}

function parseArgs(argv: string[]): Args {
  const args: Args = { rating: 'dislike', since: '30d', limit: 50, realNames: false, out: null };

  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];

    if (flag === '--real-names') {
      args.realNames = true;
      continue;
    }

    const value = argv[++i];

    if (value === undefined || value.startsWith('--')) {
      fail(`Missing value for ${flag}`);
    }

    if (flag === '--rating') {
      if (value !== 'all' && !(ASSISTANT_FEEDBACK_RATINGS as readonly string[]).includes(value)) {
        fail(`Bad --rating: ${value}`);
      }
      args.rating = value as Args['rating'];
    } else if (flag === '--since') {
      args.since = value;
    } else if (flag === '--limit') {
      args.limit = Number(value);
      if (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > 500) {
        fail(`Bad --limit: ${value} (1 to 500)`);
      }
    } else if (flag === '--out') {
      args.out = value;
    } else {
      fail(`Unknown argument: ${flag}`);
    }
  }

  return args;
}

/** "30d" or "12h" as milliseconds. */
function sinceMs(since: string): number {
  const match = /^(\d+)([dh])$/.exec(since);

  if (!match) {
    fail(`Bad --since: ${since} (for example 7d or 12h)`);
  }

  return Number(match[1]) * (match[2] === 'd' ? 24 : 1) * 3_600_000;
}

interface TraceRow {
  request_id: string;
  conversation_id: string | null;
  role: string;
  outcome: string;
  prompt_hash: string;
  messages: ReportTrace['messages'];
  rounds: ReportTrace['rounds'];
  reply: string | null;
  labels: ReportTrace['labels'];
  input_tokens: number;
  output_tokens: number;
  duration_ms: number;
  created_at: Date;
}

interface ItemRow extends TraceRow {
  rating: AssistantFeedbackRating;
  reason: string | null;
  comment: string | null;
  rated_at: Date;
}

interface SiblingRow {
  request_id: string;
  conversation_id: string;
  created_at: Date;
  outcome: string;
  labels: ReportTrace['labels'];
  last_user_text: string | null;
  rating: AssistantFeedbackRating | null;
}

function toTrace(row: TraceRow): ReportTrace {
  return {
    requestId: row.request_id,
    conversationId: row.conversation_id,
    role: row.role,
    outcome: row.outcome,
    promptHash: row.prompt_hash,
    messages: row.messages,
    rounds: row.rounds,
    reply: row.reply,
    labels: row.labels,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    durationMs: row.duration_ms,
    createdAt: row.created_at,
  };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const from = new Date(Date.now() - sinceMs(args.since));

  await dataSource.initialize();

  try {
    const rows: ItemRow[] = await dataSource.query(
      `SELECT t.*, f.rating, f.reason, f.comment, f.updated_at AS rated_at
         FROM assistant_feedback f
         JOIN assistant_traces t ON t.request_id = f.request_id
        WHERE f.updated_at >= $1 AND ($2 = 'all' OR f.rating = $2)
        ORDER BY f.updated_at DESC
        LIMIT $3`,
      [from, args.rating, args.limit],
    );

    const items: ReportItem[] = rows.map((row) => ({
      trace: toTrace(row),
      rating: row.rating,
      reason: row.reason,
      comment: row.comment,
      ratedAt: row.rated_at,
    }));

    const conversationIds = [...new Set(items.map((item) => item.trace.conversationId).filter((id): id is string => !!id))];
    const siblings = new Map<string, ReportSibling[]>();

    if (conversationIds.length > 0) {
      const siblingRows: SiblingRow[] = await dataSource.query(
        `SELECT t.request_id, t.conversation_id, t.created_at, t.outcome, t.labels,
                t.messages -> -1 ->> 'text' AS last_user_text, f.rating
           FROM assistant_traces t
           LEFT JOIN assistant_feedback f ON f.request_id = t.request_id
          WHERE t.conversation_id = ANY($1::uuid[])
          ORDER BY t.created_at`,
        [conversationIds],
      );

      for (const row of siblingRows) {
        const list = siblings.get(row.conversation_id) ?? [];
        list.push({
          requestId: row.request_id,
          createdAt: row.created_at,
          outcome: row.outcome,
          lastUserText: row.last_user_text ?? '',
          labels: row.labels,
          rating: row.rating,
        });
        siblings.set(row.conversation_id, list);
      }
    }

    const generatedAt = new Date();
    const markdown = renderReport({
      items,
      siblings,
      options: { rating: args.rating, since: args.since, realNames: args.realNames, generatedAt },
    });

    const file =
      args.out ??
      join('reports', `assistant-report-${generatedAt.toISOString().slice(0, 16).replace(/[:T]/g, '-')}-${args.rating}.md`);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, markdown, 'utf8');
    console.log(`${items.length} rated request(s), names ${args.realNames ? 'REAL' : 'masked'} → ${file}`);
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
