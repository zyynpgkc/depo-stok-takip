// Küçük yardımcılar: hata mesajı, miktar biçimi, istek kimliği.

// Supabase / ağ hatalarını kullanıcıya gösterilecek Türkçe mesaja çevirir.
// Veritabanı fonksiyonları zaten Türkçe hata mesajı döndürür; onlar olduğu gibi gösterilir.
export function friendlyError(err: unknown): string {
  const msg =
    typeof err === "object" && err !== null && "message" in err
      ? String((err as { message: unknown }).message)
      : String(err ?? "");

  if (/failed to fetch|load failed|fetch failed|network/i.test(msg)) {
    return "Bağlantı sorunu. İşlem kaydedilmemiş olabilir. Tekrar deneyin; aynı işlem iki kez kaydedilmez.";
  }
  return msg || "Beklenmeyen bir hata oluştu.";
}

// "2,5" veya "2.5" -> 2.5 ; geçersizse null
export function parseQuantity(text: string): number | null {
  const cleaned = text.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function formatQty(n: number, unit: string): string {
  return `${n.toLocaleString("tr-TR")} ${unit}`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Her işlem için benzersiz kimlik (çift gönderimi engellemek için veritabanına gider).
export function newRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  // Eski tarayıcılar için yedek yöntem
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}
