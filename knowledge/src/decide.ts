/**
 * Stoa Knowledge — decision tree walker.
 *
 * Walks a DecisionTree given the agent's current context and returns either:
 * - A terminal decision ("use", "skip", "ask_user", or "use:<cap_urn>")
 * - An UnresolvedBranch when no condition matches at a node
 *
 * The decision tree is designed to be walked by an agent using its own
 * language model — conditions are natural language predicates. This module
 * provides the traversal engine; the agent evaluates the conditions.
 *
 * For automated evaluation (without an LLM), pass a `conditionEvaluator`
 * function that maps conditions to boolean.
 */

import type { DecisionTree, DecisionNode, DecisionBranch } from "./types.js";

// ---------------------------------------------------------------------------
// Decision result types
// ---------------------------------------------------------------------------

/** Terminal decisions a tree walk can produce. */
export type TerminalDecision =
  | "use"           // use this capability
  | "skip"          // do not use this capability
  | "ask_user"      // ask the user before proceeding
  | `use:${string}`; // use a different capability (contains the cap_urn)

/**
 * Returned when a node has no branch whose condition evaluated to true.
 * The agent should handle this by asking the user or defaulting to "ask_user".
 */
export interface UnresolvedBranch {
  kind: "unresolved";
  /** The node where resolution failed. */
  node_id: string;
  /** The question at the unresolved node. */
  question: string;
  /** All branches that were evaluated. */
  branches: DecisionBranch[];
}

export type DecisionResult = TerminalDecision | UnresolvedBranch;

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

/**
 * The agent's current context, used by the condition evaluator.
 *
 * In practice this is the agent's working memory at the time of the decision.
 * The condition evaluator (LLM or rule engine) maps natural language conditions
 * against this context.
 */
export type DecisionContext = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Condition evaluator
// ---------------------------------------------------------------------------

/**
 * A function that evaluates a natural language condition against the context.
 *
 * - The built-in evaluator handles only exact string matches and the
 *   special value "otherwise" (always true, used as fallback branch).
 * - Swap in an LLM evaluator for production: the agent calls its reasoning
 *   model to evaluate each condition against its context window.
 *
 * @param condition - Natural language condition string from the tree
 * @param context   - Agent's current context
 * @returns true if the condition is satisfied, false otherwise
 */
export type ConditionEvaluator = (condition: string, context: DecisionContext) => boolean;

/**
 * Default condition evaluator: handles "otherwise" and key=value checks.
 *
 * "otherwise"                — always true (use as the last branch)
 * "context.key === value"    — exact equality check against context
 * "context.key"              — truthy check (key exists and is truthy)
 *
 * Everything else returns false. Replace with an LLM evaluator for
 * natural language conditions.
 */
export function defaultEvaluator(condition: string, context: DecisionContext): boolean {
  if (condition.trim() === "otherwise") return true;

  // "context.<key> === <value>" pattern
  const eqMatch = /^context\.(\w+)\s*===\s*(.+)$/.exec(condition.trim());
  if (eqMatch !== null) {
    const key = eqMatch[1];
    const rawValue = eqMatch[2]?.trim();
    if (key === undefined || rawValue === undefined) return false;
    const ctxValue = context[key];
    // Try to parse the expected value as JSON; fall back to string comparison
    try {
      return ctxValue === JSON.parse(rawValue);
    } catch {
      return String(ctxValue) === rawValue.replace(/^['"]|['"]$/g, "");
    }
  }

  // "context.<key>" truthy check
  const truthyMatch = /^context\.(\w+)$/.exec(condition.trim());
  if (truthyMatch !== null) {
    const key = truthyMatch[1];
    if (key === undefined) return false;
    return Boolean(context[key]);
  }

  return false;
}

// ---------------------------------------------------------------------------
// Terminal decision check
// ---------------------------------------------------------------------------

const TERMINAL_VALUES = new Set(["use", "skip", "ask_user"]);

function isTerminal(next: string): next is TerminalDecision {
  return TERMINAL_VALUES.has(next) || next.startsWith("use:");
}

// ---------------------------------------------------------------------------
// Tree walker
// ---------------------------------------------------------------------------

/**
 * Walk a decision tree given the agent's context.
 *
 * @param tree      - The DecisionTree to walk
 * @param context   - The agent's current context
 * @param evaluator - Condition evaluator (defaults to defaultEvaluator)
 * @returns A terminal decision or an UnresolvedBranch
 *
 * @example
 * ```ts
 * import { decide, defaultEvaluator } from "@stoa/knowledge";
 *
 * const result = decide(tree, {
 *   user_has_timezone: true,
 *   event_duration_known: true,
 *   slot_available: false,
 * });
 *
 * if (result === "use") {
 *   // call the capability
 * } else if (result === "skip") {
 *   // try something else
 * } else if (result === "ask_user") {
 *   // prompt the user
 * } else if (result.startsWith("use:")) {
 *   const altCap = result.slice(4); // alternative cap URN
 * } else {
 *   // result.kind === "unresolved" — no branch matched
 *   console.warn("unresolved at node", result.node_id);
 * }
 * ```
 */
export function decide(
  tree: DecisionTree,
  context: DecisionContext,
  evaluator: ConditionEvaluator = defaultEvaluator
): DecisionResult {
  // Build a node index for O(1) lookup
  const nodeIndex = new Map<string, DecisionNode>();
  for (const node of tree.nodes) {
    nodeIndex.set(node.id, node);
  }

  // Traverse, starting from entry_node, with cycle detection
  const visited = new Set<string>();
  let currentId = tree.entry_node;

  while (true) {
    if (visited.has(currentId)) {
      // Cycle detected — treat as unresolved
      const node = nodeIndex.get(currentId);
      return {
        kind: "unresolved",
        node_id: currentId,
        question: node?.question ?? "(unknown — cycle detected)",
        branches: node?.branches ?? [],
      };
    }
    visited.add(currentId);

    const node = nodeIndex.get(currentId);
    if (node === undefined) {
      // Node not found — unresolved
      return {
        kind: "unresolved",
        node_id: currentId,
        question: `(node "${currentId}" not found in tree)`,
        branches: [],
      };
    }

    // Evaluate branches in order
    let matched = false;
    for (const branch of node.branches) {
      if (evaluator(branch.condition, context)) {
        if (isTerminal(branch.next)) {
          return branch.next as TerminalDecision;
        }
        // Move to the next node
        currentId = branch.next;
        matched = true;
        break;
      }
    }

    if (!matched) {
      return {
        kind: "unresolved",
        node_id: node.id,
        question: node.question,
        branches: node.branches,
      };
    }
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Check whether a DecisionResult is a terminal decision.
 */
export function isTerminalDecision(result: DecisionResult): result is TerminalDecision {
  return typeof result === "string";
}

/**
 * Check whether a DecisionResult is unresolved.
 */
export function isUnresolved(result: DecisionResult): result is UnresolvedBranch {
  return typeof result === "object" && result.kind === "unresolved";
}

/**
 * Extract the alternative cap URN from a "use:<cap_urn>" decision.
 * Returns undefined if the decision is not a "use:" decision.
 */
export function extractAltCap(decision: TerminalDecision): string | undefined {
  if (typeof decision === "string" && decision.startsWith("use:")) {
    return decision.slice(4);
  }
  return undefined;
}
