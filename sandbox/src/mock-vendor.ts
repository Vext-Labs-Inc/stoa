/**
 * Stoa Sandbox — MockVendor.
 *
 * Patches globalThis.fetch (or a custom fetcher) to intercept all HTTP calls
 * to a vendor and return canned responses from a Snapshot instead.
 *
 * Used in unit tests and during agent development so workflows can run
 * end-to-end without touching real vendor infrastructure.
 *
 * @example
 * ```ts
 * const vendor = new MockVendor(calcomSnapshot, {
 *   base_url: "https://api.cal.com",
 * });
 * vendor.install();
 *
 * // ... run agent code that calls cal.com ...
 *
 * vendor.restore();
 * console.log(vendor.callLog); // all intercepted calls
 * ```
 */

import { type Snapshot, type Recording } from "./types.js";

// ---------------------------------------------------------------------------
// Call log entry
// ---------------------------------------------------------------------------

export interface InterceptedCall {
  url: string;
  method: string;
  body: Record<string, unknown> | undefined;
  cap_urn: string | undefined;
  matched: boolean;
  recording: Recording | undefined;
  intercepted_at: string;
}

// ---------------------------------------------------------------------------
// MockVendorOptions
// ---------------------------------------------------------------------------

export interface MockVendorOptions {
  /**
   * Base URL of the real vendor API.
   * Calls to URLs starting with this prefix are intercepted.
   * Example: "https://api.cal.com"
   */
  base_url?: string;

  /**
   * If true, calls that don't match any recording are passed through to the
   * real network (requires the environment to have real fetch access).
   * Defaults to false — unmatched calls throw.
   */
  passthrough_on_miss?: boolean;

  /**
   * Custom URL→cap_urn mapping function.
   * MockVendor uses this to determine which cap_urn to look up for a given URL.
   * Defaults to a heuristic: "urn:stoa:cap:<vendor>.<path_segments>"
   */
  url_to_cap_urn?: (url: string, method: string) => string | undefined;
}

// ---------------------------------------------------------------------------
// MockVendor
// ---------------------------------------------------------------------------

/**
 * Patches fetch to serve canned responses from a Snapshot.
 * Thread-safe for sequential test suites; not designed for concurrent patching.
 */
export class MockVendor {
  readonly snapshot: Snapshot;
  readonly opts: MockVendorOptions;

  private _originalFetch: typeof globalThis.fetch | undefined;
  private _installed = false;
  private readonly _callLog: InterceptedCall[] = [];

  /** Lookup index: cap_urn -> inputs_hash -> Recording */
  private readonly _index: Map<string, Map<string, Recording>>;

  constructor(snapshot: Snapshot, opts: MockVendorOptions = {}) {
    this.snapshot = snapshot;
    this.opts = opts;
    this._index = this._buildIndex();
  }

  /** All intercepted fetch calls since install(). */
  get callLog(): readonly InterceptedCall[] {
    return this._callLog;
  }

  /** Number of calls that matched a recording. */
  get hitCount(): number {
    return this._callLog.filter((c) => c.matched).length;
  }

  /** Number of calls with no matching recording. */
  get missCount(): number {
    return this._callLog.filter((c) => !c.matched).length;
  }

  /**
   * Install the mock — patches globalThis.fetch.
   * Call restore() when done to undo the patch.
   */
  install(): void {
    if (this._installed) return;
    this._originalFetch = globalThis.fetch;
    this._callLog.length = 0;

    const self = this;
    globalThis.fetch = async function mockedFetch(
      input: RequestInfo | URL,
      init?: RequestInit
    ): Promise<Response> {
      const url =
        input instanceof Request
          ? input.url
          : input instanceof URL
          ? input.href
          : String(input);
      const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();

      // Check if URL is within our intercept scope
      if (self.opts.base_url && !url.startsWith(self.opts.base_url)) {
        // Outside scope — pass through
        return self._originalFetch!(input, init);
      }

      // Parse body
      let body: Record<string, unknown> | undefined;
      try {
        const rawBody = init?.body;
        if (rawBody && typeof rawBody === "string") {
          body = JSON.parse(rawBody) as Record<string, unknown>;
        }
      } catch {
        body = undefined;
      }

      // Determine cap_urn
      const cap_urn = self.opts.url_to_cap_urn
        ? self.opts.url_to_cap_urn(url, method)
        : self._defaultUrlToCapUrn(url, method);

      // Look up recording
      let recording: Recording | undefined;
      let matched = false;

      if (cap_urn) {
        const capMap = self._index.get(cap_urn);
        if (capMap && body) {
          const { hashInputs } = await import("./replay.js");
          const hash = hashInputs(body);
          recording = capMap.get(hash);
          matched = recording !== undefined;
        } else if (capMap && !body) {
          // GET-style call with no body — match first recording for this cap
          recording = capMap.values().next().value;
          matched = recording !== undefined;
        }
      }

      // Log the call
      self._callLog.push({
        url,
        method,
        body,
        cap_urn,
        matched,
        recording,
        intercepted_at: new Date().toISOString(),
      });

      if (matched && recording) {
        return new Response(JSON.stringify(recording.output), {
          status: recording.error ? 400 : 200,
          headers: { "Content-Type": "application/json", "X-Stoa-Mock": "true" },
        });
      }

      // Miss
      if (self.opts.passthrough_on_miss && self._originalFetch) {
        return self._originalFetch(input, init);
      }

      throw new Error(
        `MockVendor: no recording matched for ${method} ${url} ` +
          `(cap_urn=${cap_urn ?? "unknown"}). ` +
          `Add a recording to your snapshot or set passthrough_on_miss=true.`
      );
    };

    this._installed = true;
  }

  /** Restore globalThis.fetch to its original value. */
  restore(): void {
    if (!this._installed) return;
    if (this._originalFetch !== undefined) {
      globalThis.fetch = this._originalFetch;
    }
    this._installed = false;
  }

  // ---------------------------------------------------------------------------
  // Internals
  // ---------------------------------------------------------------------------

  private _buildIndex(): Map<string, Map<string, Recording>> {
    const index = new Map<string, Map<string, Recording>>();
    for (const recording of this.snapshot.recordings) {
      let capMap = index.get(recording.cap_urn);
      if (!capMap) {
        capMap = new Map();
        index.set(recording.cap_urn, capMap);
      }
      capMap.set(recording.inputs_hash, recording);
    }
    return index;
  }

  /**
   * Default heuristic: convert a URL + method to a cap URN.
   * "https://api.cal.com/v1/events/create" -> "urn:stoa:cap:cal.events.create"
   *
   * This is intentionally loose — vendors should provide url_to_cap_urn
   * for precise matching.
   */
  private _defaultUrlToCapUrn(url: string, _method: string): string | undefined {
    try {
      const parsed = new URL(url);
      const vendor = parsed.hostname.replace(/^api\./, "").split(".")[0];
      if (!vendor) return undefined;
      const pathSegments = parsed.pathname
        .replace(/^\/v\d+\//, "") // strip /v1/, /v2/ etc.
        .replace(/\//g, ".")
        .replace(/^\./, "")
        .replace(/\.$/, "");
      return `urn:stoa:cap:${vendor}.${pathSegments}`;
    } catch {
      return undefined;
    }
  }
}
