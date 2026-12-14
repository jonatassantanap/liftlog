/**
 * Claude integration (browser, user's own API key).
 *
 * Optional: only used when the user adds an API key. Structured output
 * (`messages.parse` with a strict Zod schema) turns a messy spreadsheet or
 * document into an AiProgram, which we convert into the LiftLog Program
 * Format and send through the normal import review screen.
 *
 * The SDK is loaded lazily so the app shell stays small and offline-first.
 */
import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import type { Exercise, Settings } from '../db/types';
import { EQUIPMENT, MUSCLE_GROUPS } from '../db/types';
import { EQUIPMENT_LABEL } from './labels';
import { programFileSchema, type ProgramFile } from './programFormat';

export const DEFAULT_MODEL = 'claude-opus-5-5';
// Refusal fallback: if a request is declined, the API retries on a suitable model.
const BETAS = ['server-side-fallback-2026-07-01'];

export class AIError extends Error {}

async function client(ai: Settings['ai']): Promise<Anthropic> {
  if (!ai.apiKey) throw new AIError('Primeiro adicione sua chave da API da Anthropic em Ajustes → Assistente de IA.');
  if (!navigator.onLine) throw new AIError('Você está sem internet. Os recursos de IA precisam de conexão.');
  const { default: AnthropicSDK } = await import('@anthropic-ai/sdk');
  // The key lives only on this device; the browser talks to Anthropic directly.
  return new AnthropicSDK({ apiKey: ai.apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 });
}

/** Human-friendly message for any error thrown by an AI call. */
export async function aiErrorMessage(e: unknown): Promise<string> {
  if (e instanceof AIError) return e.message;
  const { default: A } = await import('@anthropic-ai/sdk');
  if (e instanceof A.AuthenticationError) return 'Sua chave da API foi recusada. Confira em Ajustes → Assistente de IA.';
  if (e instanceof A.PermissionDeniedError) return 'Sua chave da API não tem acesso a este modelo.';
  if (e instanceof A.NotFoundError) return 'Modelo não encontrado. Confira o nome do modelo em Ajustes → Assistente de IA.';
  if (e instanceof A.RateLimitError) return 'A Anthropic limitou as chamadas. Espere um pouco e tente de novo.';
  if (e instanceof A.BadRequestError) {
    if (/credit balance/i.test(e.message)) return 'Sua conta da Anthropic está sem créditos (console.anthropic.com → Billing).';
    return `O pedido foi recusado: ${e.message}`;
  }
  if (e instanceof A.APIConnectionError) return 'Não consegui falar com a Anthropic. Confira a conexão e tente de novo.';
  if (e instanceof A.APIUserAbortError) return 'Interrompido.';
  if (e instanceof A.APIError) return `Erro da Anthropic ${e.status ?? ''}: ${e.message}`;
  return (e as Error)?.message ?? 'Something went wrong.';
}

/** Cheap key/model check (no tokens used). */
export async function testConnection(ai: Settings['ai']): Promise<string> {
  const c = await client(ai);
  const m = await c.models.retrieve(ai.model || DEFAULT_MODEL);
  return m.display_name;
}

// ---------------------------------------------------------------- structured program output

const n = <T extends z.ZodTypeAny>(t: T) => t.nullable();

/**
 * Schema the model must fill. It is deliberately flat (no unions or
 * free-form maps) so it works with strict structured outputs; we convert it
 * into the richer LiftLog Program Format afterwards.
 */
export const aiProgramSchema = z.object({
  name: z.string().describe('Short program name'),
  description: n(z.string()),
  weeks: z.number().int().describe('Total weeks including deload weeks'),
  progression: z.object({
    type: z.enum(['double', 'linear', 'rpe', 'none']),
    increment: n(z.number()).describe('Weight increment for double/linear, in the user unit'),
    percentPerRpe: n(z.number()).describe('For rpe progression: % load change per RPE point off target'),
  }),
  rpeRamp: n(z.number()).describe('RPE added to working sets each week (e.g. 0.5), or null'),
  deloadWeeks: z.array(z.number().int()).describe('Week numbers (1-based) that are deloads'),
  days: z.array(
    z.object({
      name: z.string(),
      exercises: z.array(
        z.object({
          exercise: z.string().describe('Exact library name when an equivalent exists'),
          sets: z.number().int().describe('Number of working sets (ignored when setList is not empty)'),
          reps: z.string().describe('"8", "6-10" or "8+" for AMRAP'),
          rpe: n(z.number()).describe('Target RPE 6-10 (convert RIR as 10 - RIR)'),
          percent1RM: n(z.number()),
          restSeconds: n(z.number().int()),
          superset: n(z.string()).describe('Same letter for adjacent exercises done as a superset'),
          notes: n(z.string()),
          setList: z
            .array(z.object({ reps: z.string(), rpe: n(z.number()), type: z.enum(['working', 'amrap', 'drop']) }))
            .describe('Only when sets differ from each other; otherwise empty'),
          weekChanges: z
            .array(
              z.object({
                week: z.number().int(),
                sets: n(z.number().int()),
                reps: n(z.string()),
                rpe: n(z.number()),
                exercise: n(z.string()).describe('Replacement exercise for that week'),
                skip: z.boolean(),
              }),
            )
            .describe('Per-week differences from the base prescription; empty if none'),
        }),
      ),
    }),
  ),
  newExercises: z
    .array(
      z.object({
        name: z.string(),
        equipment: z.enum(EQUIPMENT),
        mechanic: z.enum(['compound', 'isolation']),
        primary: z.array(z.enum(MUSCLE_GROUPS)),
        secondary: z.array(z.enum(MUSCLE_GROUPS)),
      }),
    )
    .describe('Exercises used that are not in the library'),
  notes: z.array(z.string()).describe('Assumptions you made or things the user should double-check'),
});

export type AiProgram = z.infer<typeof aiProgramSchema>;

const nn = <T>(v: T | null | undefined) => (v == null ? undefined : v);

/** AiProgram → LiftLog Program Format (validated). */
export function aiProgramToFile(p: AiProgram): ProgramFile {
  const raw = {
    format: 'liftlog-program',
    version: 1,
    name: p.name,
    description: nn(p.description),
    weeks: Math.max(1, p.weeks),
    progression: {
      type: p.progression.type,
      increment: nn(p.progression.increment),
      percentPerRpe: nn(p.progression.percentPerRpe),
    },
    rpeRamp: nn(p.rpeRamp),
    deloadWeeks: p.deloadWeeks,
    days: p.days.map((d) => ({
      name: d.name,
      exercises: d.exercises.map((e) => ({
        exercise: e.exercise,
        sets: e.setList.length
          ? e.setList.map((s) => ({ reps: s.reps, rpe: nn(s.rpe), type: s.type }))
          : Math.max(1, e.sets),
        reps: e.reps,
        rpe: nn(e.rpe),
        percent: nn(e.percent1RM),
        rest: nn(e.restSeconds),
        superset: nn(e.superset) || undefined,
        notes: nn(e.notes) || undefined,
        byWeek: e.weekChanges.length
          ? Object.fromEntries(
              e.weekChanges.map((c) => [
                String(c.week),
                Object.fromEntries(
                  Object.entries({ sets: nn(c.sets), reps: nn(c.reps), rpe: nn(c.rpe), exercise: nn(c.exercise), skip: c.skip || undefined }).filter(
                    ([, v]) => v !== undefined,
                  ),
                ),
              ]),
            )
          : undefined,
      })),
    })),
    newExercises: p.newExercises,
  };
  return programFileSchema.parse(raw);
}

export function libraryList(library: Exercise[]): string {
  return library
    .filter((e) => !e.archived)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((e) => `- ${e.name} (${EQUIPMENT_LABEL[e.equipment]})`)
    .join('\n');
}

const EXTRACT_SYSTEM = `You convert workout programs into LiftLog's structured program schema.
- Keep the author's intent: days, exercise order, sets, reps, effort targets, supersets, rest, notes, deloads and week-to-week changes.
- Map exercise names to the exact library names below when they are the same movement (e.g. "DB bench" → "Dumbbell Bench Press"). Otherwise keep the original name and add it to newExercises.
- Effort: use RPE 6-10. Convert RIR with RPE = 10 - RIR. "To failure" = 10. If no effort is given, leave rpe null.
- Express repeating weeks once and put per-week differences in weekChanges. If the source lists every week, detect the base week and record only the differences. Use rpeRamp only if effort rises evenly every week.
- Do not invent loads; LiftLog suggests weights. Ignore warm-up sets for barbell lifts (LiftLog adds them).
- If the source is ambiguous, pick the most reasonable reading and say so in notes.`;

/** Turn arbitrary text (spreadsheet dump, notes) into a ProgramFile. */
export async function extractProgram(
  ai: Settings['ai'],
  opts: { source: string; library: Exercise[]; unit: 'kg' | 'lb' },
): Promise<{ file: ProgramFile; notes: string[] }> {
  const c = await client(ai);
  const { betaZodOutputFormat } = await import('@anthropic-ai/sdk/helpers/beta/zod');
  const system = `${EXTRACT_SYSTEM}\n\nWeight unit: ${opts.unit}.\n\nEXERCISE LIBRARY:\n${libraryList(opts.library)}`;
  const intro = 'Convert this program into the schema. It may be a spreadsheet export (one block per sheet, cells separated by " | "), a document, or notes.';
  const res = await c.beta.messages.parse({
    model: ai.model || DEFAULT_MODEL,
    max_tokens: 16000,
    betas: BETAS,
    fallbacks: 'default',
    output_config: { effort: 'high', format: betaZodOutputFormat(aiProgramSchema) },
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: `${intro}\n\n<source>\n${opts.source}\n</source>` }],
  });
  if (res.stop_reason === 'refusal') throw new AIError('A IA se recusou a converter isso. Tente outro texto.');
  if (res.stop_reason === 'max_tokens') throw new AIError('O programa era longo demais para converter de uma vez. Tente menos semanas ou uma aba da planilha por vez.');
  if (!res.parsed_output) throw new AIError('A resposta da IA não seguiu o formato de programa. Tente de novo.');
  return { file: aiProgramToFile(res.parsed_output), notes: res.parsed_output.notes };
}

// ---------------------------------------------------------------- spreadsheets

/** Maximum characters of spreadsheet text we send (we refuse rather than truncate). */
export const MAX_SOURCE_CHARS = 300_000;

export async function spreadsheetToText(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xlsx')) {
    const { default: readXlsxFile } = await import('read-excel-file/browser');
    const sheets = await readXlsxFile(file);
    return sheets
      .map(({ sheet, data }) => {
        const rows = data
          .map((r) => r.map((c) => (c == null ? '' : c instanceof Date ? c.toISOString().slice(0, 10) : String(c)).trim()))
          .filter((r) => r.some(Boolean))
          .map((r) => {
            // drop trailing empty cells
            let end = r.length;
            while (end > 0 && !r[end - 1]) end--;
            return r.slice(0, end).join(' | ');
          });
        return rows.length ? `## Sheet: ${sheet}\n${rows.join('\n')}` : '';
      })
      .filter(Boolean)
      .join('\n\n');
  }
  if (name.endsWith('.xls') || name.endsWith('.numbers') || name.endsWith('.ods')) {
    throw new AIError('Esse tipo de arquivo não é suportado. No app de planilhas, use "Exportar / Baixar como" → .xlsx ou .csv.');
  }
  return file.text(); // .csv, .tsv, .txt, .md
}

// ---------------------------------------------------------------- history mapping

const nstr = () => z.string().nullable();

/** Strict version of the history mapping for structured outputs (every key present, nulls allowed). */
export const aiHistoryMappingSchema = z.object({
  columns: z.object({
    date: z.string(),
    time: nstr(),
    workout: nstr(),
    exercise: z.string(),
    weight: nstr(),
    reps: z.string(),
    rpe: nstr(),
    rir: nstr(),
    setOrder: nstr(),
    setType: nstr(),
    notes: nstr(),
    duration: nstr(),
    endTime: nstr(),
    unit: nstr(),
  }),
  dateFormat: z.enum(['auto', 'DMY', 'MDY', 'YMD', 'unix-seconds', 'unix-ms']),
  weightUnit: z.enum(['kg', 'lb']),
  setTypeValues: z.object({ warmup: z.array(z.string()), drop: z.array(z.string()), failure: z.array(z.string()) }),
  exerciseNames: z.array(z.object({ source: z.string(), liftlog: z.string() })),
  notes: z.array(z.string()),
});

/** Ask Claude for a history mapping. `prompt` is the same text a chat user would paste. */
export async function extractHistoryMapping(ai: Settings['ai'], prompt: string) {
  const c = await client(ai);
  const { betaZodOutputFormat } = await import('@anthropic-ai/sdk/helpers/beta/zod');
  const res = await c.beta.messages.parse({
    model: ai.model || DEFAULT_MODEL,
    max_tokens: 16000,
    betas: BETAS,
    fallbacks: 'default',
    output_config: { effort: 'high', format: betaZodOutputFormat(aiHistoryMappingSchema) },
    system: 'You map workout-log CSV exports onto LiftLog\'s import mapping. Use exact header names from the file. Map exercise names to the exact LiftLog library names only when they are the same movement.',
    messages: [{ role: 'user', content: prompt }],
  });
  if (res.stop_reason === 'refusal') throw new AIError('A IA se recusou a mapear este arquivo.');
  if (res.stop_reason === 'max_tokens') throw new AIError('A resposta veio cortada. Tente de novo ou use a opção de copiar para um chat.');
  if (!res.parsed_output) throw new AIError('A resposta da IA não seguiu o formato de mapeamento. Tente de novo.');
  return res.parsed_output;
}
