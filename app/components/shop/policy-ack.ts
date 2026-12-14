export type PolicyKey = "sale" | "shipping" | "returns";

const KEY = "mm-shop-policy-ack";
const EVENT = "mm-policy-ack";

const PATHS: Record<PolicyKey, RegExp> = {
  sale: /\/condiciones-de-venta\/?$/,
  shipping: /\/envios\/?$/,
  returns: /\/devoluciones\/?$/,
};

type AckMap = Partial<Record<PolicyKey, string>>;

function readMap(): AckMap {
  if (typeof window === "undefined") return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || "{}") as AckMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function policyKeyFromPath(pathname: string): PolicyKey | null {
  const path = pathname.replace(/^\/(en|fr)(?=\/)/, "");
  for (const [key, pattern] of Object.entries(PATHS) as Array<[PolicyKey, RegExp]>) {
    if (pattern.test(path)) return key;
  }
  return null;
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

export function markPolicyRead(key: PolicyKey) {
  if (typeof window === "undefined") return;
  const map = readMap();
  if (map[key]) return;
  map[key] = new Date().toISOString();
  localStorage.setItem(KEY, JSON.stringify(map));
  window.dispatchEvent(new Event(EVENT));
}

export function onPolicyAck(listener: () => void) {
  window.addEventListener(EVENT, listener);
  window.addEventListener("storage", listener);
  window.addEventListener("focus", listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener("storage", listener);
    window.removeEventListener("focus", listener);
  };
}
