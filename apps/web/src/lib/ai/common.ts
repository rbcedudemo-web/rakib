import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { aiCostUsd } from "@rupshi/shared";
import { createAdminClient } from "@/lib/supabase/admin";

/** Why an AI call did not give an answer; each has a Bangla text under tutor.error.* / aimark.error.*. */
export type AiErrorCode = "noKey" | "aiBusy" | "aiFailed" | "refused";

export class AiError extends Error {
  constructor(public readonly code: AiErrorCode, public readonly usage?: AiUsage) {
    super(code);
  }
}

export interface AiUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export function hasAiKey() {
  return !!process.env.ANTHROPIC_API_KEY;
}

export function aiClient(timeoutMs: number) {
  if (!hasAiKey()) throw new AiError("noKey");
  return new Anthropic({ maxRetries: 2, timeout: timeoutMs });
}

/** Turns an SDK error into one of our codes (the key is wrong, the service is busy, ...). */
export function aiErrorFrom(err: unknown, label: string): AiError {
  if (err instanceof AiError) return err;
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return new AiError("noKey");
  if (err instanceof Anthropic.RateLimitError || err instanceof Anthropic.InternalServerError || err instanceof Anthropic.APIConnectionError)
    return new AiError("aiBusy");
  console.error(`${label}: AI request failed`, err);
  return new AiError("aiFailed");
}

export function usageOf(message: Anthropic.Beta.BetaMessage): AiUsage {
  const u = message.usage;
  // Cached input is billed at a tenth of the price; count it that way so the cost log is honest.
  const cacheRead = u.cache_read_input_tokens ?? 0;
  const inputTokens = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + cacheRead;
  const outputTokens = u.output_tokens ?? 0;
  const billedInput = inputTokens - cacheRead * 0.9;
  return { model: message.model, inputTokens, outputTokens, costUsd: aiCostUsd(message.model, billedInput, outputTokens) };
}

export function jsonOf(message: Anthropic.Beta.BetaMessage, label: string): unknown {
  const text = message.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  try {
    return JSON.parse(text);
  } catch {
    console.error(`${label}: answer was not JSON`, message.stop_reason);
    return null;
  }
}

/** Writes the AI cost to ai_usage_log (Admin → AI usage). Never blocks the main work. */
export async function logAiUsage(task: "tutor" | "marking" | "question_bank", usage: AiUsage, ids: { userId?: string | null; lessonId?: string | null }) {
  try {
    const { error } = await createAdminClient().from("ai_usage_log").insert({
      task,
      user_id: ids.userId ?? null,
      lesson_id: ids.lessonId ?? null,
      model: usage.model,
      input_tokens: usage.inputTokens,
      output_tokens: usage.outputTokens,
      cost_usd: usage.costUsd,
    });
    if (error) console.error("ai_usage_log insert failed", error);
  } catch (error) {
    console.error("ai_usage_log insert failed", error);
  }
}
