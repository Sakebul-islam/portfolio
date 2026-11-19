/** Contact-form query types — shared by the form, API, email template and admin inbox. */
export const QUERY_TYPES = [
  { value: "job", label: "Full-time role", hint: "Hiring for a position" },
  { value: "freelance", label: "Freelance project", hint: "Website, app or landing page" },
  { value: "collab", label: "Collaboration", hint: "Open source, side project, partnership" },
  { value: "question", label: "Question", hint: "About my work, stack or blog" },
  { value: "general", label: "Something else", hint: "Just saying hi is welcome too" },
] as const;

export type QueryType = (typeof QUERY_TYPES)[number]["value"];

export const queryLabel = (v: string) => QUERY_TYPES.find((q) => q.value === v)?.label ?? "Something else";
export const isQueryType = (v: unknown): v is QueryType => QUERY_TYPES.some((q) => q.value === v);
