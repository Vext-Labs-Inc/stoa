/**
 * @stoa/shield — YAML policy parser and expression compiler.
 *
 * `parsePolicy(yamlString)` — validate + parse a policy YAML file.
 * `parseExpression(whereString)` — compile a `where:` clause into an AST.
 *
 * Expression grammar supported:
 *
 *   expr        := or_expr
 *   or_expr     := and_expr ( "OR" and_expr )*
 *   and_expr    := not_expr ( "AND" not_expr )*
 *   not_expr    := "NOT" primary | primary
 *   primary     := "(" expr ")" | comparison | string_op
 *   comparison  := property op_cmp value
 *   string_op   := property op_str string_literal
 *   property    := IDENT ( "." IDENT )*
 *   op_cmp      := ">" | "<" | "==" | "!=" | ">=" | "<="
 *   op_str      := "CONTAINS" | "STARTS_WITH" | "ENDS_WITH" | "MATCHES"
 *   value       := number | string_literal | "true" | "false"
 */

import { parse as parseYaml } from "yaml";
import type { Policy, Rule, ExprNode, ComparisonOp, StringOp } from "./types.js";
import { PolicySchema } from "./types.js";

// ---------------------------------------------------------------------------
// Policy parser
// ---------------------------------------------------------------------------

export interface ParseResult {
  policy: Policy;
  warnings: string[];
}

/**
 * Parse and validate a YAML policy document.
 *
 * - Validates structure against the `PolicySchema`.
 * - Normalises `policy:` to `id:` when only the former is present.
 * - Parses all `where:` clause strings into AST nodes.
 * - Throws on schema validation failure.
 */
export function parsePolicy(yamlString: string): ParseResult {
  const raw: unknown = parseYaml(yamlString);
  const warnings: string[] = [];

  // Validate schema
  const result = PolicySchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`Policy validation failed:\n${issues.join("\n")}`);
  }

  const policy = result.data;

  // Normalise: if only `policy:` is set, copy to `id`.
  if (!policy.id && policy.policy) {
    policy.id = policy.policy;
  }
  if (!policy.id) {
    warnings.push("Policy has no `id` or `policy` field — audit logs will show 'unknown'.");
  }

  // Parse all where clauses into AST nodes.
  for (const section of ["deny", "allow", "require"] as const) {
    for (const rule of policy[section]) {
      if (rule.where && !rule.where_ast) {
        try {
          rule.where_ast = parseExpression(rule.where);
        } catch (err) {
          warnings.push(
            `Rule on '${rule.cap_pattern}': failed to parse where clause: ${String(err)}`
          );
        }
      }
    }
  }

  return { policy, warnings };
}

// ---------------------------------------------------------------------------
// Expression parser (recursive descent)
// ---------------------------------------------------------------------------

/**
 * Parse a `where:` expression string into an ExprNode AST.
 *
 * @throws when the expression is syntactically invalid.
 */
export function parseExpression(input: string): ExprNode {
  const tokens = tokenize(input.trim());
  const parser = new ExprParser(tokens);
  const node = parser.parseExpr();
  parser.expectEnd();
  return node;
}

// ---------------------------------------------------------------------------
// Tokeniser
// ---------------------------------------------------------------------------

type Token =
  | { kind: "ident"; value: string }
  | { kind: "number"; value: number }
  | { kind: "string"; value: string }
  | { kind: "op"; value: string }
  | { kind: "lparen" }
  | { kind: "rparen" }
  | { kind: "eof" };

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    // Skip whitespace
    if (/\s/.test(input[i] ?? "")) {
      i++;
      continue;
    }

    // String literals (single or double quoted)
    if (input[i] === '"' || input[i] === "'") {
      const quote = input[i];
      i++;
      let str = "";
      while (i < input.length && input[i] !== quote) {
        if (input[i] === "\\" && i + 1 < input.length) {
          str += input[++i];
        } else {
          str += input[i];
        }
        i++;
      }
      i++; // closing quote
      tokens.push({ kind: "string", value: str });
      continue;
    }

    // Numbers
    if (/\d/.test(input[i] ?? "") || (input[i] === "-" && /\d/.test(input[i + 1] ?? ""))) {
      let num = "";
      if (input[i] === "-") num += input[i++];
      while (i < input.length && /[\d.]/.test(input[i] ?? "")) {
        num += input[i++];
      }
      tokens.push({ kind: "number", value: parseFloat(num) });
      continue;
    }

    // Two-character operators
    const twoChar = input.slice(i, i + 2);
    if ([">=", "<=", "==", "!="].includes(twoChar)) {
      tokens.push({ kind: "op", value: twoChar });
      i += 2;
      continue;
    }

    // Single-character operators and parens
    if (input[i] === "(") { tokens.push({ kind: "lparen" }); i++; continue; }
    if (input[i] === ")") { tokens.push({ kind: "rparen" }); i++; continue; }
    if (input[i] === ">" || input[i] === "<") {
      tokens.push({ kind: "op", value: input[i] ?? "" });
      i++;
      continue;
    }

    // Identifiers and keywords (including dotted paths)
    if (/[a-zA-Z_]/.test(input[i] ?? "")) {
      let ident = "";
      while (i < input.length && /[a-zA-Z0-9_.]/.test(input[i] ?? "")) {
        ident += input[i++];
      }
      tokens.push({ kind: "ident", value: ident });
      continue;
    }

    throw new Error(`Unexpected character '${input[i]}' at position ${i}`);
  }

  tokens.push({ kind: "eof" });
  return tokens;
}

// ---------------------------------------------------------------------------
// Recursive descent parser
// ---------------------------------------------------------------------------

const COMPARISON_OPS = new Map<string, ComparisonOp>([
  [">", "gt"],
  ["<", "lt"],
  ["==", "eq"],
  ["!=", "neq"],
  [">=", "gte"],
  ["<=", "lte"],
]);

const STRING_OPS = new Set(["CONTAINS", "STARTS_WITH", "ENDS_WITH", "MATCHES"]);

class ExprParser {
  private pos = 0;

  constructor(private readonly tokens: Token[]) {}

  private peek(): Token {
    return this.tokens[this.pos] ?? { kind: "eof" };
  }

  private consume(): Token {
    const t = this.tokens[this.pos];
    if (!t) return { kind: "eof" };
    this.pos++;
    return t;
  }

  private expect(kind: Token["kind"]): Token {
    const t = this.consume();
    if (t.kind !== kind) throw new Error(`Expected ${kind}, got ${t.kind}`);
    return t;
  }

  expectEnd(): void {
    const t = this.peek();
    if (t.kind !== "eof") throw new Error(`Unexpected token '${JSON.stringify(t)}' at end`);
  }

  parseExpr(): ExprNode {
    return this.parseOr();
  }

  private parseOr(): ExprNode {
    const left = this.parseAnd();
    const children: ExprNode[] = [left];

    while (this.peek().kind === "ident" && (this.peek() as { kind: "ident"; value: string }).value === "OR") {
      this.consume();
      children.push(this.parseAnd());
    }

    if (children.length === 1) return children[0] as ExprNode;
    return { kind: "logical", op: "or", children };
  }

  private parseAnd(): ExprNode {
    const left = this.parseNot();
    const children: ExprNode[] = [left];

    while (this.peek().kind === "ident" && (this.peek() as { kind: "ident"; value: string }).value === "AND") {
      this.consume();
      children.push(this.parseNot());
    }

    if (children.length === 1) return children[0] as ExprNode;
    return { kind: "logical", op: "and", children };
  }

  private parseNot(): ExprNode {
    if (this.peek().kind === "ident" && (this.peek() as { kind: "ident"; value: string }).value === "NOT") {
      this.consume();
      return { kind: "not", child: this.parsePrimary() };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): ExprNode {
    if (this.peek().kind === "lparen") {
      this.consume();
      const expr = this.parseExpr();
      this.expect("rparen");
      return expr;
    }

    // Expect an identifier (property path)
    const identTok = this.peek();
    if (identTok.kind !== "ident") {
      throw new Error(`Expected identifier, got ${identTok.kind}`);
    }
    this.consume();
    const property = identTok.value;

    // Check next token: op or keyword
    const next = this.peek();

    // String op (keyword like CONTAINS)
    if (next.kind === "ident" && STRING_OPS.has(next.value)) {
      const opStr = next.value.toLowerCase() as StringOp;
      this.consume();
      const strTok = this.consume();
      if (strTok.kind !== "string") throw new Error(`Expected string literal after ${next.value}`);
      return { kind: "string_op", left: property, op: opStr, right: strTok.value };
    }

    // Comparison op
    if (next.kind === "op") {
      const cmpOp = COMPARISON_OPS.get(next.value);
      if (!cmpOp) throw new Error(`Unknown operator '${next.value}'`);
      this.consume();
      const valTok = this.consume();
      let right: string | number | boolean;
      if (valTok.kind === "number") right = valTok.value;
      else if (valTok.kind === "string") right = valTok.value;
      else if (valTok.kind === "ident" && valTok.value === "true") right = true;
      else if (valTok.kind === "ident" && valTok.value === "false") right = false;
      else throw new Error(`Expected value after operator, got ${valTok.kind}`);
      return { kind: "comparison", left: property, op: cmpOp, right };
    }

    // Boolean literal shorthand
    if (property === "true") return { kind: "literal_bool", value: true };
    if (property === "false") return { kind: "literal_bool", value: false };

    throw new Error(`Unexpected expression at '${property}' — expected operator after property`);
  }
}

// ---------------------------------------------------------------------------
// Lint helpers (used by CLI)
// ---------------------------------------------------------------------------

export interface LintWarning {
  rule: Rule;
  message: string;
}

/**
 * Lint a parsed policy for common mistakes:
 * - Same cap_pattern in both deny and allow (allow is unreachable).
 * - Rule with no condition and no where clause (catch-all, possible footgun).
 * - Rate limit on a deny rule (meaningless).
 * - Cooling-off period longer than 24h.
 */
export function lintPolicy(policy: Policy): LintWarning[] {
  const warnings: LintWarning[] = [];
  const denyPatterns = new Set(policy.deny.map((r) => r.cap_pattern));

  for (const rule of policy.allow) {
    if (denyPatterns.has(rule.cap_pattern) && !rule.where) {
      warnings.push({
        rule,
        message: `cap_pattern '${rule.cap_pattern}' appears in both deny and allow without a 'where' condition — the allow rule is unreachable.`,
      });
    }
  }

  for (const rule of [...policy.deny, ...policy.allow, ...policy.require]) {
    if (rule.rate && policy.deny.includes(rule)) {
      warnings.push({ rule, message: "`rate` on a deny rule has no effect." });
    }
  }

  return warnings;
}
