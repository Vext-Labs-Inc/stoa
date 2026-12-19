/**
 * @stoa/shield — Policy parse tests.
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { parsePolicy, parseExpression } from "../src/parse.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const examplesDir = join(__dirname, "../examples");

// ---------------------------------------------------------------------------
// YAML example parsing
// ---------------------------------------------------------------------------

describe("parsePolicy — corporate-default.policy.yaml", () => {
  const yaml = readFileSync(join(examplesDir, "corporate-default.policy.yaml"), "utf8");

  it("parses without throwing", () => {
    expect(() => parsePolicy(yaml)).not.toThrow();
  });

  it("has the correct policy id", () => {
    const { policy } = parsePolicy(yaml);
    expect(policy.id ?? policy.policy).toBe("corporate-default");
  });

  it("has deny, allow, require sections", () => {
    const { policy } = parsePolicy(yaml);
    expect(policy.deny.length).toBeGreaterThan(0);
    expect(policy.allow.length).toBeGreaterThan(0);
    expect(policy.require.length).toBeGreaterThan(0);
  });

  it("all deny rules have cap_pattern starting with urn:stoa:cap:", () => {
    const { policy } = parsePolicy(yaml);
    for (const rule of policy.deny) {
      expect(rule.cap_pattern).toMatch(/^urn:stoa:cap:/);
    }
  });

  it("parses where clauses into AST nodes", () => {
    const { policy } = parsePolicy(yaml);
    // The first deny rule has a where clause.
    const firstDeny = policy.deny[0];
    expect(firstDeny).toBeDefined();
    if (firstDeny?.where) {
      expect(firstDeny.where_ast).toBeDefined();
      expect(firstDeny.where_ast?.kind).toBe("comparison");
    }
  });

  it("allow rules have rate fields", () => {
    const { policy } = parsePolicy(yaml);
    const allowWithRate = policy.allow.filter((r) => r.rate);
    expect(allowWithRate.length).toBeGreaterThan(0);
  });

  it("require rules have model_attestation_class", () => {
    const { policy } = parsePolicy(yaml);
    const requireWithAttestation = policy.require.filter((r) => r.model_attestation_class);
    expect(requireWithAttestation.length).toBeGreaterThan(0);
  });
});

describe("parsePolicy — healthcare.policy.yaml", () => {
  const yaml = readFileSync(join(examplesDir, "healthcare.policy.yaml"), "utf8");

  it("parses without throwing", () => {
    expect(() => parsePolicy(yaml)).not.toThrow();
  });

  it("has healthcare policy id", () => {
    const { policy } = parsePolicy(yaml);
    expect(policy.id ?? policy.policy).toBe("healthcare-hipaa-v1");
  });

  it("has TEE_rooted require rule for phi caps", () => {
    const { policy } = parsePolicy(yaml);
    const phiRule = policy.require.find(
      (r) => r.cap_pattern.includes("phi") && r.model_attestation_class === "TEE_rooted"
    );
    expect(phiRule).toBeDefined();
  });

  it("has deny rule for non-hipaa zone", () => {
    const { policy } = parsePolicy(yaml);
    const zoneRule = policy.deny.find((r) => r.where?.includes("us-hipaa"));
    expect(zoneRule).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// Expression parser tests
// ---------------------------------------------------------------------------

describe("parseExpression", () => {
  it("parses a simple numeric comparison", () => {
    const ast = parseExpression("budget.amount_cents > 100000");
    expect(ast.kind).toBe("comparison");
    if (ast.kind === "comparison") {
      expect(ast.left).toBe("budget.amount_cents");
      expect(ast.op).toBe("gt");
      expect(ast.right).toBe(100000);
    }
  });

  it("parses a CONTAINS string op", () => {
    const ast = parseExpression('side_effect_class CONTAINS "external"');
    expect(ast.kind).toBe("string_op");
    if (ast.kind === "string_op") {
      expect(ast.left).toBe("side_effect_class");
      expect(ast.op).toBe("contains");
      expect(ast.right).toBe("external");
    }
  });

  it("parses an AND expression", () => {
    const ast = parseExpression("budget.amount_cents > 100 AND privacy.record_count > 10");
    expect(ast.kind).toBe("logical");
    if (ast.kind === "logical") {
      expect(ast.op).toBe("and");
      expect(ast.children.length).toBe(2);
    }
  });

  it("parses a NOT expression", () => {
    const ast = parseExpression('NOT privacy.zone == "us-hipaa"');
    expect(ast.kind).toBe("not");
  });

  it("parses nested parens", () => {
    const ast = parseExpression(
      '(budget.amount_cents > 1000) AND (side_effect_class CONTAINS "external")'
    );
    expect(ast.kind).toBe("logical");
  });

  it("parses >= operator", () => {
    const ast = parseExpression("budget.amount_cents >= 50000");
    expect(ast.kind).toBe("comparison");
    if (ast.kind === "comparison") expect(ast.op).toBe("gte");
  });

  it("parses != operator", () => {
    const ast = parseExpression('privacy.zone != "eu-gdpr"');
    expect(ast.kind).toBe("comparison");
    if (ast.kind === "comparison") expect(ast.op).toBe("neq");
  });

  it("throws on invalid expression", () => {
    expect(() => parseExpression("budget.amount_cents >")).toThrow();
  });
});
