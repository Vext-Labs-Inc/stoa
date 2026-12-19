/**
 * @stoa/knowledge — decide() tests.
 *
 * Tests:
 * 1. Walk a 5-node tree — terminal "use" returned correctly
 * 2. Terminal "skip" returned correctly
 * 3. "ask_user" terminal
 * 4. "use:<cap_urn>" terminal (redirect to different cap)
 * 5. Unresolved branch — no condition matches
 * 6. Cycle detection
 * 7. Missing node reference
 * 8. defaultEvaluator: "otherwise", "context.key", "context.key === value"
 * 9. isTerminalDecision / isUnresolved helpers
 * 10. extractAltCap helper
 */

import { describe, it, expect } from "vitest";
import {
  decide,
  defaultEvaluator,
  isTerminalDecision,
  isUnresolved,
  extractAltCap,
} from "../src/decide.js";
import type { DecisionTree, DecisionContext } from "../src/decide.js";

// ---------------------------------------------------------------------------
// Fixture: 5-node tree
//
// root
//  ├── event_exists=true → check_update (node 2)
//  └── otherwise → check_auth (node 3)
//
// check_update
//  ├── context.prefer_update === true → use:urn:stoa:cap:cal.events.update@1.0.0
//  └── otherwise → ask_user
//
// check_auth
//  ├── context.auth_connected → check_slot (node 4)
//  └── otherwise → use:urn:stoa:cap:cal.auth.connect@1.0.0
//
// check_slot
//  ├── context.slot_available → use
//  └── otherwise → find_slot (node 5)
//
// find_slot
//  ├── context.has_alternatives → skip
//  └── otherwise → ask_user
// ---------------------------------------------------------------------------

const FIVE_NODE_TREE: DecisionTree = {
  cap_urn: "urn:stoa:cap:cal.events.create@1.5.2",
  version: "1.0",
  entry_node: "root",
  nodes: [
    {
      id: "root",
      question: "Does an event already exist for this request?",
      branches: [
        { condition: "context.event_exists", next: "check_update" },
        { condition: "otherwise", next: "check_auth" },
      ],
    },
    {
      id: "check_update",
      question: "Should we update instead of create?",
      branches: [
        {
          condition: "context.prefer_update === true",
          next: "use:urn:stoa:cap:cal.events.update@1.0.0",
        },
        { condition: "otherwise", next: "ask_user" },
      ],
    },
    {
      id: "check_auth",
      question: "Is the calendar integration connected?",
      branches: [
        { condition: "context.auth_connected", next: "check_slot" },
        {
          condition: "otherwise",
          next: "use:urn:stoa:cap:cal.auth.connect@1.0.0",
        },
      ],
    },
    {
      id: "check_slot",
      question: "Is the requested time slot available?",
      branches: [
        { condition: "context.slot_available", next: "use" },
        { condition: "otherwise", next: "find_slot" },
      ],
    },
    {
      id: "find_slot",
      question: "Can we find an alternative slot automatically?",
      branches: [
        { condition: "context.has_alternatives", next: "skip" },
        { condition: "otherwise", next: "ask_user" },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// 1. Terminal "use"
// ---------------------------------------------------------------------------

describe("decide() — terminal use", () => {
  it("returns 'use' when auth is connected and slot is available", () => {
    const ctx: DecisionContext = {
      event_exists: false,
      auth_connected: true,
      slot_available: true,
    };
    expect(decide(FIVE_NODE_TREE, ctx)).toBe("use");
  });
});

// ---------------------------------------------------------------------------
// 2. Terminal "skip"
// ---------------------------------------------------------------------------

describe("decide() — terminal skip", () => {
  it("returns 'skip' when auth connected, slot unavailable, but alternatives exist", () => {
    const ctx: DecisionContext = {
      event_exists: false,
      auth_connected: true,
      slot_available: false,
      has_alternatives: true,
    };
    expect(decide(FIVE_NODE_TREE, ctx)).toBe("skip");
  });
});

// ---------------------------------------------------------------------------
// 3. Terminal "ask_user"
// ---------------------------------------------------------------------------

describe("decide() — terminal ask_user", () => {
  it("returns 'ask_user' when slot unavailable and no alternatives", () => {
    const ctx: DecisionContext = {
      event_exists: false,
      auth_connected: true,
      slot_available: false,
      has_alternatives: false,
    };
    expect(decide(FIVE_NODE_TREE, ctx)).toBe("ask_user");
  });

  it("returns 'ask_user' when event exists but prefer_update is not true", () => {
    const ctx: DecisionContext = {
      event_exists: true,
      prefer_update: false,
    };
    expect(decide(FIVE_NODE_TREE, ctx)).toBe("ask_user");
  });
});

// ---------------------------------------------------------------------------
// 4. Terminal "use:<cap_urn>"
// ---------------------------------------------------------------------------

describe("decide() — use:<cap_urn> redirect", () => {
  it("redirects to cal.auth.connect when not authenticated", () => {
    const ctx: DecisionContext = {
      event_exists: false,
      auth_connected: false,
    };
    const result = decide(FIVE_NODE_TREE, ctx);
    expect(result).toBe("use:urn:stoa:cap:cal.auth.connect@1.0.0");
    expect(extractAltCap(result as string)).toBe("urn:stoa:cap:cal.auth.connect@1.0.0");
  });

  it("redirects to cal.events.update when event exists and prefer_update is true", () => {
    const ctx: DecisionContext = {
      event_exists: true,
      prefer_update: true,
    };
    const result = decide(FIVE_NODE_TREE, ctx);
    expect(result).toBe("use:urn:stoa:cap:cal.events.update@1.0.0");
  });
});

// ---------------------------------------------------------------------------
// 5. Unresolved branch
// ---------------------------------------------------------------------------

describe("decide() — unresolved", () => {
  it("returns unresolved when no condition matches and there is no 'otherwise'", () => {
    const noOtherwiseTree: DecisionTree = {
      cap_urn: "urn:stoa:cap:test.cap@1.0.0",
      version: "1.0",
      entry_node: "root",
      nodes: [
        {
          id: "root",
          question: "Is the sky blue?",
          branches: [
            { condition: "context.sky_is_green", next: "use" },
            { condition: "context.sky_is_red", next: "skip" },
            // No "otherwise" branch
          ],
        },
      ],
    };

    const result = decide(noOtherwiseTree, { sky_is_blue: true });
    expect(isUnresolved(result)).toBe(true);
    if (isUnresolved(result)) {
      expect(result.node_id).toBe("root");
      expect(result.branches).toHaveLength(2);
    }
  });
});

// ---------------------------------------------------------------------------
// 6. Cycle detection
// ---------------------------------------------------------------------------

describe("decide() — cycle detection", () => {
  it("returns unresolved when a cycle is detected", () => {
    const cycleTree: DecisionTree = {
      cap_urn: "urn:stoa:cap:test.cycle@1.0.0",
      version: "1.0",
      entry_node: "a",
      nodes: [
        {
          id: "a",
          question: "Node A",
          branches: [{ condition: "otherwise", next: "b" }],
        },
        {
          id: "b",
          question: "Node B",
          branches: [{ condition: "otherwise", next: "a" }], // cycle back to a
        },
      ],
    };

    const result = decide(cycleTree, {});
    expect(isUnresolved(result)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 7. Missing node reference
// ---------------------------------------------------------------------------

describe("decide() — missing node", () => {
  it("returns unresolved when a branch references a non-existent node", () => {
    const badTree: DecisionTree = {
      cap_urn: "urn:stoa:cap:test.bad@1.0.0",
      version: "1.0",
      entry_node: "root",
      nodes: [
        {
          id: "root",
          question: "Go somewhere?",
          branches: [{ condition: "otherwise", next: "nonexistent_node" }],
        },
      ],
    };

    const result = decide(badTree, {});
    expect(isUnresolved(result)).toBe(true);
    if (isUnresolved(result)) {
      expect(result.node_id).toBe("nonexistent_node");
    }
  });
});

// ---------------------------------------------------------------------------
// 8. defaultEvaluator
// ---------------------------------------------------------------------------

describe("defaultEvaluator()", () => {
  it("'otherwise' always returns true", () => {
    expect(defaultEvaluator("otherwise", {})).toBe(true);
  });

  it("'context.key' returns true when key is truthy", () => {
    expect(defaultEvaluator("context.auth_connected", { auth_connected: true })).toBe(true);
    expect(defaultEvaluator("context.auth_connected", { auth_connected: false })).toBe(false);
    expect(defaultEvaluator("context.auth_connected", {})).toBe(false);
  });

  it("'context.key === value' returns true on exact match", () => {
    expect(defaultEvaluator("context.prefer_update === true", { prefer_update: true })).toBe(true);
    expect(defaultEvaluator("context.prefer_update === true", { prefer_update: false })).toBe(false);
  });

  it("'context.key === value' handles numeric values", () => {
    expect(defaultEvaluator("context.count === 3", { count: 3 })).toBe(true);
    expect(defaultEvaluator("context.count === 3", { count: 4 })).toBe(false);
  });

  it("unknown condition returns false", () => {
    expect(defaultEvaluator("the sky is blue", { sky: true })).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 9. Helpers
// ---------------------------------------------------------------------------

describe("isTerminalDecision() / isUnresolved()", () => {
  it("classifies terminal strings correctly", () => {
    expect(isTerminalDecision("use")).toBe(true);
    expect(isTerminalDecision("skip")).toBe(true);
    expect(isTerminalDecision("ask_user")).toBe(true);
    expect(isTerminalDecision("use:urn:stoa:cap:foo@1.0")).toBe(true);
  });

  it("classifies unresolved objects correctly", () => {
    const unresolved = { kind: "unresolved" as const, node_id: "x", question: "?", branches: [] };
    expect(isUnresolved(unresolved)).toBe(true);
    expect(isTerminalDecision(unresolved as never)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 10. extractAltCap
// ---------------------------------------------------------------------------

describe("extractAltCap()", () => {
  it("extracts the cap URN from a use: decision", () => {
    expect(extractAltCap("use:urn:stoa:cap:cal.auth.connect@1.0.0")).toBe(
      "urn:stoa:cap:cal.auth.connect@1.0.0"
    );
  });

  it("returns undefined for non-use: decisions", () => {
    expect(extractAltCap("use")).toBeUndefined();
    expect(extractAltCap("skip")).toBeUndefined();
    expect(extractAltCap("ask_user")).toBeUndefined();
  });
});
