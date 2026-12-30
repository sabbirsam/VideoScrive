// Chooses which API key to use and rests keys that hit a limit. Pure code so it can be tested.
export function classify({ status = 0, message = '', retryAfter = 0 }) {
  const m = message.toLowerCase();
  if (status === 401 || (status === 403 && /key|auth|permission/.test(m)) || (status === 400 && /api key not valid|invalid api key/.test(m))) return { kind: 'bad_key', rest: Infinity };
  // Google says "quota" for its short per-minute limits too, and tells when to come back: then rest only that long.
  const again = status === 429 && /retry in ([\d.]+)\s*(ms|s)\b/.exec(m);
  if (again) return { kind: 'rate_limit', rest: Math.max(1000, Math.ceil(again[1] * (again[2] === 's' ? 1000 : 1))) };
  if (/oauth refresh failed \(http 4|no refresh is available|credentials file/.test(m)) return { kind: 'sign_in_again', rest: Infinity };
  if (status === 402 || /insufficient_quota|exceeded your current quota|credit balance|spend(ing)? (limit|cap)|billing/.test(m)) return { kind: 'quota', rest: 3600e3 };
  if (status === 429) return { kind: 'rate_limit', rest: Math.max(1000, retryAfter * 1000 || 60e3) };
  if (status === 0 || status === 408 || status >= 500) return { kind: 'temporary', rest: 10e3 };
  return { kind: 'request', rest: 0 };
}

export class KeyPool {
  constructor(now = Date.now) { this.now = now; this.rest = new Map(); this.cursor = new Map(); this.uses = new Map(); }
  available(keys) { return keys.filter((k) => (this.rest.get(k.id)?.until || 0) <= this.now()); }
  // Keys in the order they should be tried. mode: round_robin | in_order
  order(provider, keys, mode, sticky) {
    const ok = this.available(keys);
    if (!ok.length) return [];
    const held = sticky && ok.find((k) => k.id === sticky);
    if (held) return [held, ...ok.filter((k) => k !== held)];
    if (mode !== 'round_robin') return ok;
    const last = keys.findIndex((k) => k.id === this.cursor.get(provider));
    return [...keys.slice(last + 1), ...keys.slice(0, last + 1)].filter((k) => ok.includes(k));
  }
  used(provider, id) { this.cursor.set(provider, id); this.uses.set(id, (this.uses.get(id) || 0) + 1); }
  failed(id, info) { const c = classify(info); if (c.rest) this.rest.set(id, { until: this.now() + c.rest, kind: c.kind }); return c; }
  reset(id) { this.rest.delete(id); }
  status(id) { const r = this.rest.get(id); return r && r.until > this.now() ? { state: r.kind, until: r.until === Infinity ? null : r.until, uses: this.uses.get(id) || 0 } : { state: 'ready', uses: this.uses.get(id) || 0 }; }
  nextReady(keys) { return Math.min(...keys.map((k) => this.rest.get(k.id)?.until || 0)); }
}
