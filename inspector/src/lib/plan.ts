/**
 * Stoa Inspector — multi-step plan executor.
 *
 * Executes a Plan sequentially: each step's inputs can be mapped from
 * previous step outputs via JSONPath-like dot-notation (e.g. "$.id" from
 * the previous step's response.output).
 *
 * Does not support fan-out in this release — fan_out is validated but
 * parallel execution is not implemented; steps run sequentially.
 */

import type { Plan, PlanStep, StepResult, StoaResponse, CapabilityEntry } from "./types.js";
import { callCap } from "./client.js";

export interface PlanRunOptions {
  endpoint: string;
  plan: Plan;
  capabilities: CapabilityEntry[];
  agentJwt?: string;
  /** Called after each step completes (for streaming UI updates). */
  onStep?: (result: StepResult, index: number) => void;
}

/**
 * Resolve a JSONPath-style key from an object.
 * Supports simple dot paths: "$.contact.id" -> obj.contact.id
 * Returns undefined when the path does not resolve.
 */
function resolveJsonPath(obj: unknown, path: string): unknown {
  if (!path.startsWith("$")) return undefined;
  const parts = path.replace(/^\$\.?/, "").split(".");
  let cur: unknown = obj;
  for (const part of parts) {
    if (part === "") continue;
    if (cur === null || cur === undefined) return undefined;
    if (typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

/**
 * Build a step's resolved input by merging static_input with values
 * mapped from the previous step's output via input_mapping.
 */
function resolveStepInput(
  step: PlanStep,
  prevOutput: Record<string, unknown> | undefined
): Record<string, unknown> {
  const resolved: Record<string, unknown> = { ...step.static_input };

  for (const [field, path] of Object.entries(step.input_mapping)) {
    if (!prevOutput) continue;
    const value = resolveJsonPath(prevOutput, path);
    if (value !== undefined) {
      resolved[field] = value;
    }
  }

  return resolved;
}

/**
 * Execute a Plan against the given endpoint.
 *
 * Returns all step results. Steps are executed sequentially;
 * on error the run halts and remaining steps stay as "pending".
 */
export async function executePlan(opts: PlanRunOptions): Promise<StepResult[]> {
  const { endpoint, plan, capabilities, agentJwt, onStep } = opts;

  const results: StepResult[] = plan.steps.map((step, i) => ({
    step_index: i,
    cap_urn: step.cap_urn,
    idem_key: `${plan.id}-step${i}-${Date.now()}`,
    status: "pending" as const,
  }));

  let prevOutput: Record<string, unknown> | undefined;

  for (let i = 0; i < plan.steps.length; i++) {
    const step = plan.steps[i]!;
    const result = results[i]!;

    const cap = capabilities.find(
      (c) => c.id === step.cap_id || c.urn === step.cap_urn
    );

    if (!cap) {
      result.status = "error";
      result.error = `Capability "${step.cap_id}" not found in manifest.`;
      onStep?.(result, i);
      break;
    }

    result.status = "running";
    onStep?.(result, i);

    const input = resolveStepInput(step, prevOutput);

    try {
      const { request, response, durationMs } = await callCap({
        endpoint,
        cap,
        input,
        agentJwt,
        idemKey: result.idem_key,
        planId: plan.id,
        step: i,
      });

      result.request = request;
      result.response = response;
      result.duration_ms = durationMs;
      result.status = response.status === "error" ? "error" : "ok";
      result.error = response.error?.message;

      prevOutput = response.output ?? {};
    } catch (err) {
      result.status = "error";
      result.error = String(err);
      onStep?.(result, i);
      break;
    }

    onStep?.(result, i);
  }

  return results;
}

/** Generate a random plan ID. */
export function newPlanId(): string {
  const arr = new Uint8Array(6);
  crypto.getRandomValues(arr);
  return "plan-" + Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Generate a new empty step for the canvas. */
export function newStep(cap: CapabilityEntry): PlanStep {
  const arr = new Uint8Array(4);
  crypto.getRandomValues(arr);
  const id = Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
  return {
    id,
    cap_id: cap.id,
    cap_urn: cap.urn ?? `urn:stoa:cap:${cap.id}`,
    label: cap.summary,
    input_mapping: {},
    static_input: {},
    compensation_urn: cap.compensation_urn ?? cap.side_effects?.rollback,
  };
}
