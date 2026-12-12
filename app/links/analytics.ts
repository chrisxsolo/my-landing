const STORAGE_KEY = "chris_hub_user_id";
const channels: Record<string, string[]> = {
  instagram: ["instagram.com"], tiktok: ["tiktok.com"], google: ["google.com"],
  twitter: ["twitter.com", "t.co", "x.com"], facebook: ["facebook.com", "fb.com"],
  youtube: ["youtube.com", "youtu.be"],
};

export function referrerCategory(ref: string) {
  if (!ref) return "direct";
  try {
    const host = new URL(ref).hostname;
    return Object.keys(channels).find(key =>
      channels[key].some(domain => host === domain || host.endsWith("." + domain))) ?? "other";
  } catch {
    return "other";
  }
}

function device(ua: string) {
  if (/iPad|Tablet/i.test(ua)) return "tablet";
  return /iPhone|Android.*Mobile|Mobile/i.test(ua) ? "mobile" : "desktop";
}

export function trackLink(linkId?: number) {
  try {
    let userId = localStorage.getItem(STORAGE_KEY);
    if (!userId) {
      userId = `user_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
      localStorage.setItem(STORAGE_KEY, userId);
    }
    const body = JSON.stringify({ linkId, userId, referrer: referrerCategory(document.referrer), device: device(navigator.userAgent) });
    const path = linkId === undefined ? "/api/links/view" : "/api/links/click";
    if (navigator.sendBeacon?.(path, new Blob([body], { type: "application/json" }))) return;
    void fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true })
      .catch(() => console.warn("[links] Analytics unavailable"));
  } catch {
    // Storage can be disabled. The anchor must still open natively.
    console.warn("[links] Skipping analytics");
  }
}
