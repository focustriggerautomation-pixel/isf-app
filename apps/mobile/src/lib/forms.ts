import { useCallback, useState } from 'react';
import type { z } from 'zod';

type FieldErrors<T> = Partial<Record<keyof T & string, string>> & { _form?: string };

/** Minimal form state with validation by a shared zod schema. */
export function useZodForm<S extends z.ZodType<object>>(schema: S, initial: z.input<S>) {
  const [values, setValues] = useState<z.input<S>>(initial);
  const [errors, setErrors] = useState<FieldErrors<z.input<S>>>({});

  const setField = useCallback(<K extends keyof z.input<S>>(key: K, value: z.input<S>[K]) => {
    setValues((v) => ({ ...(v as object), [key]: value }) as z.input<S>);
    setErrors((e) => ({ ...e, [key]: undefined }));
  }, []);

  /** Returns parsed output, or null after recording field errors. */
  const validate = useCallback((): z.output<S> | null => {
    const result = schema.safeParse(values);
    if (result.success) {
      setErrors({});
      return result.data;
    }
    const next: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const key = String(issue.path[0] ?? '_form');
      if (!next[key]) next[key] = issue.message;
    }
    setErrors(next as FieldErrors<z.input<S>>);
    return null;
  }, [schema, values]);

  const setFormError = useCallback((message: string) => setErrors((e) => ({ ...e, _form: message })), []);
  const reset = useCallback(() => {
    setValues(initial);
    setErrors({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { values, errors, setField, validate, setFormError, reset, setValues };
}

/** Field errors from a failed `safeParse`: the first message per top-level field; others under `_form`. */
export type FieldMessages = Record<string, string | undefined>;

export function fieldErrors(error: { issues: { path: PropertyKey[]; message: string }[] }): FieldMessages {
  const out: FieldMessages = {};
  for (const issue of error.issues) out[String(issue.path[0] ?? '_form')] ??= issue.message;
  return out;
}
