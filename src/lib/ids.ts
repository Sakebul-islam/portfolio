/** Database ids are UUIDs. Anything else is rejected before it reaches a query. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

/** Reads an id from a form: a valid UUID, or null (for "create new"). */
export const formId = (form: FormData, key = "id") => {
  const v = String(form.get(key) ?? "").trim();
  return isUuid(v) ? v : null;
};
