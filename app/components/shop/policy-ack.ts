export type PolicyKey = "sale" | "shipping" | "returns";

const KEY = "mm-shop-policy-ack";
const EVENT = "mm-policy-ack";

type AckMap = Partial<Record<PolicyKey, string>>;

function readMap(): AckMap {
  if (typeof window === "undefined") return {};
  try {
    const parsed = JSON.parse(sessionStorage.getItem(KEY) || "{}") as AckMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeMap(map: AckMap) {
  sessionStorage.setItem(KEY, JSON.stringify(map));
  window.dispatchEvent(new Event(EVENT));
}

export function readPolicyAck(): Record<PolicyKey, boolean> {
  const map = readMap();
  return {
    sale: Boolean(map.sale),
    shipping: Boolean(map.shipping),
    returns: Boolean(map.returns),
  };
}

export function allPoliciesRead(ack = readPolicyAck()) {
  return ack.sale && ack.shipping && ack.returns;
}

export function clearPolicyAck() {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(KEY);
  localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(EVENT));
}

export function markPolicyRead(key: PolicyKey) {
  if (typeof window === "undefined") return;
  const map = readMap();
  if (map[key]) return;
  map[key] = new Date().toISOString();
  writeMap(map);
}

export function onPolicyAck(listener: () => void) {
  window.addEventListener(EVENT, listener);
  window.addEventListener("focus", listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener("focus", listener);
  };
}
