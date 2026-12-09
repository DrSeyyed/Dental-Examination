import { z } from 'zod';
import {
  medicalItem,
  medicalKeys,
  treatmentKeys,
  treatmentSchema,
  text,
  examinationSchema,
  type Examination,
} from './examination';
export const textPaths = [
  'chiefComplaint',
  'historyOfPresentIllness',
  'medicalHistory.remarks',
  'mucosalLesions.diagnosis',
  'mucosalLesions.treatmentPlan',
] as const;
const shared = {
  evidence: z.string().min(1).max(2000),
  reason: z.string().max(1000),
};
export const changeSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('text'),
      path: z.enum(textPaths),
      action: z.enum(['add', 'replace', 'clear']),
      value: text,
      ...shared,
    })
    .strict(),
  z
    .object({
      kind: z.literal('medical'),
      path: z.enum(medicalKeys),
      action: z.enum(['replace', 'clear']),
      value: medicalItem.nullable(),
      ...shared,
    })
    .strict(),
  z
    .object({
      kind: z.literal('treatment'),
      path: z.enum(
        treatmentKeys as [
          (typeof treatmentKeys)[number],
          ...(typeof treatmentKeys)[number][],
        ],
      ),
      action: z.enum(['add', 'replace', 'remove', 'clear']),
      value: treatmentSchema.nullable(),
      ...shared,
    })
    .strict(),
]);
export const extractionSchema = z
  .object({
    changes: z.array(changeSchema).max(100),
    warnings: z.array(z.string().max(1000)).max(100),
  })
  .strict();
export type Change = z.infer<typeof changeSchema>;
export function changePath(change: Change) {
  return change.kind === 'medical'
    ? `medicalHistory.${change.path}`
    : change.kind === 'treatment'
      ? `treatmentPlan.${change.path}`
      : change.path;
}
export function currentValue(exam: Examination, change: Change): unknown {
  return changePath(change)
    .split('.')
    .reduce((v: any, k) => v?.[k], exam);
}
export function applyChanges(original: Examination, changes: Change[]) {
  const data = structuredClone(original);
  for (const c of changes) {
    if (c.kind === 'text') {
      const keys = c.path.split('.');
      const target = keys.length === 1 ? data : (data as any)[keys[0]];
      const key = keys.at(-1)!;
      target[key] =
        c.action === 'clear'
          ? null
          : c.action === 'add' && target[key]
            ? `${target[key]}\n${c.value || ''}`
            : c.value;
    }
    if (c.kind === 'medical')
      data.medicalHistory[c.path] =
        c.action === 'clear'
          ? { status: 'unknown', details: null }
          : medicalItem.parse(c.value);
    if (c.kind === 'treatment') {
      const previous = data.treatmentPlan[c.path];
      if (c.action === 'clear')
        data.treatmentPlan[c.path] = {
          status: 'unknown',
          procedures: [],
          description: null,
          consultation: null,
          notes: null,
        };
      else if (c.action === 'replace')
        data.treatmentPlan[c.path] = treatmentSchema.parse(c.value);
      else if (c.action === 'remove') {
        for (const p of c.value?.procedures || []) {
          previous.procedures = previous.procedures.flatMap((old) => {
            if (old.name.toLowerCase() !== p.name.toLowerCase()) return [old];
            if (!p.teeth.length) return [];
            const teeth = old.teeth.filter((t) => !p.teeth.includes(t));
            return teeth.length ? [{ ...old, teeth }] : [];
          });
        }
      } else {
        const extra = treatmentSchema.parse(c.value);
        for (const p of extra.procedures) {
          const existing = previous.procedures.find(
            (x) =>
              x.name.toLowerCase() === p.name.toLowerCase() &&
              x.notes === p.notes,
          );
          if (existing)
            existing.teeth = [...new Set([...existing.teeth, ...p.teeth])];
          else previous.procedures.push(p);
        }
        if (extra.status !== 'unknown') previous.status = extra.status;
        for (const k of ['description', 'consultation', 'notes'] as const)
          if (extra[k])
            previous[k] = [previous[k], extra[k]].filter(Boolean).join('\n');
      }
    }
  }
  return examinationSchema.parse(data);
}
