import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().url("DATABASE_URL must be a valid connection URL"),
  LLM_PROVIDER: z.enum(["gemini", "groq", "anthropic"]).default("gemini"),
  LLM_API_KEY: z.string().optional(),
  LLM_MODEL: z.string().optional(),
  /** Comma separated, overrides the provider's default fallback models. */
  LLM_FALLBACK_MODELS: z.string().optional(),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
  /** Email digests are sent through Resend; without a key they are skipped and Slack still works. */
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().min(3).optional(),
  /** Langfuse tracing is on only when both are set. Content capture can be switched off. */
  LANGFUSE_SECRET_KEY: z.string().min(1).optional(),
  LANGFUSE_PROJECT_ID: z.string().min(1).optional(),
  LANGFUSE_BASE_URL: z.string().url().default("https://cloud.langfuse.com"),
  LANGFUSE_CAPTURE_CONTENT: z.enum(["true", "false"]).default("true"),
  /** Bearer token the scheduler presents to /api/cron/digest. Unset disables the endpoint. */
  CRON_SECRET: z.string().min(16, "CRON_SECRET must be at least 16 characters").optional(),
});

export type Env = Readonly<z.infer<typeof envSchema>>;

/** Validate environment variables once, failing fast with a readable message. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid environment: ${problems}`);
  }
  return Object.freeze(result.data);
}

let cached: Env | undefined;

export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
