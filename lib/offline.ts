// ÇEVRİMDIŞI ÇALIŞMA
//
// 1) Okuma önbelleği: Veritabanından okunan veriler telefona (localStorage) kaydedilir.
//    İnternet yoksa son kaydedilen veri gösterilir ("son güncelleme" saatiyle).
//
// 2) İşlem kuyruğu: İnternet yokken yapılan işlemler (giriş, çıkış, transfer, sayım, onay)
//    telefonda sıraya alınır; internet gelince SIRAYLA veritabanı fonksiyonlarına gönderilir.
//    - Her işlem benzersiz request_id taşıdığı için tekrar gönderimde çift kayıt oluşmaz.
//    - Sunucu 10 saniye içinde yanıt vermezse işlem yine sıraya alınır (yanıt gecikmesi kötü durumu).
//    - Bu arada stok değiştiyse (örn. yetersiz stok) işlem reddedilir ve kullanıcıya
//      kırmızı uyarıyla gösterilir; sessizce kaybolmaz.

import { getSupabase } from "./supabase";
import { friendlyError } from "./helpers";

const QUEUE_KEY = "depo:queue";
const CACHE_PREFIX = "depo:cache:";
export const QUEUE_EVENT = "depo-queue-changed";

// Sunucudan yanıt bekleme süresi (milisaniye)
let requestTimeoutMs = 10000;
export function setRequestTimeoutMs(ms: number): void {
  requestTimeoutMs = ms;
}

class RequestTimeoutError extends Error {
  constructor() {
    super("Sunucu zamanında yanıt vermedi (zaman aşımı).");
    this.name = "RequestTimeoutError";
  }
}

function isTimeout(err: unknown): boolean {
  return err instanceof RequestTimeoutError;
}

// Bir isteği en fazla requestTimeoutMs kadar bekler
function withTimeout<T>(work: PromiseLike<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new RequestTimeoutError()), requestTimeoutMs);
    Promise.resolve(work).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

export type QueueItem = {
  id: string;
  fn: string;
  args: Record<string, unknown>;
  label: string;
  created_at: string;
  status: "bekliyor" | "reddedildi";
  error?: string;
};

// ---------------- Yardımcılar ----------------

export function isBrowserOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

export function isNetworkError(err: unknown): boolean {
  if (isBrowserOffline() || isTimeout(err)) return true;
  const text =
    typeof err === "object" && err !== null
      ? `${String((err as { name?: unknown }).name ?? "")} ${String((err as { message?: unknown }).message ?? "")}`
      : String(err ?? "");
  return /failed to fetch|load failed|fetch failed|network|retryablefetch|networkerror/i.test(text);
}

function readStorage(key: string): string | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(key, value);
  } catch {
    // depolama dolu veya kapalı: çevrimdışı özellik çalışmaz ama uygulama bozulmaz
  }
}

function notify(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(QUEUE_EVENT));
}

// ---------------- Okuma önbelleği ----------------

export function saveCache(key: string, value: unknown): void {
  writeStorage(CACHE_PREFIX + key, JSON.stringify({ savedAt: Date.now(), value }));
}

export function loadCache<T>(key: string): { savedAt: number; value: T } | null {
  const raw = readStorage(CACHE_PREFIX + key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as { savedAt: number; value: T };
  } catch {
    return null;
  }
}

// Önce internetten okumayı dener; başarılıysa önbelleğe yazar.
// İnternet yoksa önbellekteki son veriyi döndürür.
export async function cachedRead<T>(key: string, read: () => Promise<T>): Promise<T> {
  if (!isBrowserOffline()) {
    try {
      const value = await read();
      saveCache(key, value);
      return value;
    } catch (e) {
      if (!isNetworkError(e)) throw e;
    }
  }
  const cached = loadCache<T>(key);
  if (cached) return cached.value;
  throw new Error("Çevrimdışısınız ve bu veri daha önce telefona kaydedilmemiş. İnternete bağlanınca tekrar deneyin.");
}

// ---------------- İşlem kuyruğu ----------------

export function getQueue(): QueueItem[] {
  const raw = readStorage(QUEUE_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as QueueItem[];
  } catch {
    return [];
  }
}

function saveQueue(queue: QueueItem[]): void {
  writeStorage(QUEUE_KEY, JSON.stringify(queue));
  notify();
}

export function enqueue(id: string, fn: string, args: Record<string, unknown>, label: string): void {
  const queue = getQueue();
  if (queue.some((q) => q.id === id)) return; // aynı işlem zaten sırada
  queue.push({ id, fn, args, label, created_at: new Date().toISOString(), status: "bekliyor" });
  saveQueue(queue);
}

export function dismissQueueItem(id: string): void {
  saveQueue(getQueue().filter((q) => q.id !== id));
}

export function pendingCount(): number {
  return getQueue().filter((q) => q.status === "bekliyor").length;
}

// Çıkış yapılırken: önbellek ve kuyruk silinir (başka kullanıcının verisi telefonda kalmasın)
export function clearOfflineData(): void {
  try {
    if (typeof localStorage === "undefined") return;
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k === QUEUE_KEY || k.startsWith(CACHE_PREFIX))) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    // yoksay
  }
  notify();
}

export type QueueReason = "offline" | "timeout";

export type SubmitResult = { queued: true; reason: QueueReason } | { queued: false; data: unknown };

// İşlemi gönderir. İnternet yoksa (veya bağlantı koparsa) sıraya alır.
// İş kuralı hatası (yetersiz stok, yetki vb.) olursa hatayı fırlatır.
export async function submitOrQueue(
  queueId: string,
  fn: string,
  args: Record<string, unknown>,
  label: string
): Promise<SubmitResult> {
  if (isBrowserOffline()) {
    enqueue(queueId, fn, args, label);
    return { queued: true, reason: "offline" };
  }
  try {
    const { data, error } = await withTimeout(getSupabase().rpc(fn, args));
    if (error) {
      if (isNetworkError(error)) {
        enqueue(queueId, fn, args, label);
        return { queued: true, reason: "offline" };
      }
      throw error;
    }
    return { queued: false, data };
  } catch (e) {
    if (isNetworkError(e)) {
      enqueue(queueId, fn, args, label);
      return { queued: true, reason: isTimeout(e) ? "timeout" : "offline" };
    }
    throw e;
  }
}

let syncing = false;

// Sıradaki işlemleri sırayla gönderir.
export async function syncQueue(): Promise<{ sent: number; rejected: number }> {
  const result = { sent: 0, rejected: 0 };
  if (syncing || isBrowserOffline()) return result;
  syncing = true;
  try {
    for (const item of getQueue()) {
      if (item.status !== "bekliyor") continue;
      try {
        const { error } = await withTimeout(getSupabase().rpc(item.fn, item.args));
        if (error) throw error;
        saveQueue(getQueue().filter((q) => q.id !== item.id));
        result.sent++;
      } catch (e) {
        if (isNetworkError(e)) break; // bağlantı yine koptu: kalanlar sırada beklesin
        saveQueue(
          getQueue().map((q) => (q.id === item.id ? { ...q, status: "reddedildi", error: friendlyError(e) } : q))
        );
        result.rejected++;
      }
    }
  } finally {
    syncing = false;
  }
  return result;
}
