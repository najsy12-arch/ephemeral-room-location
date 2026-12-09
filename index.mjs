const MIN_TTL_MS = 1_000;
const MAX_TTL_MS = 120_000;
const validId = id => typeof id === "string" && /^[a-z0-9_-]{1,128}$/i.test(id);
const validCoord = (value, max) => Number.isFinite(value) && Math.abs(value) <= max;
const rounded = (value, factor) => Math.round(value * factor) / factor || 0;

/**
 * Create a separate in-memory policy for one room. The caller must supply
 * authenticated IDs and authoritative membership and consent changes.
 * No storage, timers, geolocation APIs, network calls, or logging.
 */
export function createRoomLocationPolicy({ ttlMs = 30_000, precision = 3, clock = Date.now } = {}) {
  if (!Number.isInteger(ttlMs) || ttlMs < MIN_TTL_MS || ttlMs > MAX_TTL_MS) throw new RangeError("Unsupported marker lifetime.");
  if (![2, 3].includes(precision)) throw new RangeError("Precision must be 2 or 3 decimal places.");
  if (typeof clock !== "function") throw new TypeError("A clock function is required.");
  const scale = 10 ** precision;
  const members = new Map();
  const markers = new Map();
  let closed = false;
  let previousTime = 0;

  function sweep() {
    const time = clock();
    if (!Number.isSafeInteger(time) || time < 0 || time > Number.MAX_SAFE_INTEGER - ttlMs) throw new RangeError("Invalid clock.");
    previousTime = Math.max(previousTime, time);
    for (const [id, marker] of markers) {
      if (marker.expiresAt <= previousTime) markers.delete(id);
    }
    return previousTime;
  }

  function join(memberId) {
    if (closed || !validId(memberId) || members.has(memberId)) return false;
    sweep();
    members.set(memberId, { view: false, share: false, since: null });
    return true;
  }

  function leave(memberId) {
    markers.delete(memberId);
    return members.delete(memberId);
  }

  function setConsent(memberId, { view, share } = {}) {
    const member = members.get(memberId);
    if (closed || !member) return false;
    if ((view !== undefined && typeof view !== "boolean") || (share !== undefined && typeof share !== "boolean")) {
      throw new TypeError("Consent must be boolean.");
    }
    const now = sweep();
    if (typeof view === "boolean") member.view = view;
    if (typeof share === "boolean" && share !== member.share) {
      member.share = share;
      member.since = share ? now : null;
      markers.delete(memberId);
    }
    return true;
  }

  function publish(memberId, sample) {
    const now = sweep();
    const member = members.get(memberId);
    if (closed || !member?.share || !sample || typeof sample !== "object") return false;
    const { lat, lng, sampledAt } = sample;
    if (!validCoord(lat, 90) || !validCoord(lng, 180) ||
        !Number.isSafeInteger(sampledAt) || sampledAt <= member.since || sampledAt > now ||
        now - sampledAt >= ttlMs || (markers.has(memberId) && markers.get(memberId).sampledAt >= sampledAt)) return false;

    // Retain only rounded coordinates and timing needed for expiration.
    markers.set(memberId, { lat: rounded(lat, scale), lng: rounded(lng, scale), sampledAt, expiresAt: sampledAt + ttlMs });
    return true;
  }

  function view(viewerId) {
    sweep();
    if (closed || !members.get(viewerId)?.view) return null;
    return [...markers].map(([memberId, marker]) => ({
      memberId, lat: marker.lat, lng: marker.lng, expiresAt: marker.expiresAt,
    }));
  }

  function close() {
    closed = true;
    members.clear();
    markers.clear();
  }

  return { join, leave, setConsent, publish, view, close, sweep };
}
