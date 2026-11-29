"use client";

// Ürün seçici: ürün kodu veya adıyla arama yapar, sonuçlardan biri seçilir.
// Sonuç yoksa "Ürün bulunamadı" uyarısı gösterir (kötü durum senaryosu).

import { useEffect, useState } from "react";
import { searchProducts, type Product } from "../lib/data";
import { friendlyError } from "../lib/helpers";

type Props = {
  selected: Product | null;
  onSelect: (product: Product | null) => void;
};

export default function ProductPicker({ selected, onSelect }: Props) {
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<Product[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Yazmayı bıraktıktan 300 ms sonra ara
  useEffect(() => {
    if (selected) return;
    const t = term.trim();
    if (t.length < 2) return;

    let active = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      setError(null);
      try {
        const list = await searchProducts(t);
        if (active) {
          setResults(list);
          setSearched(true);
        }
      } catch (e) {
        if (active) setError(friendlyError(e));
      } finally {
        if (active) setSearching(false);
      }
    }, 300);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [term, selected]);

  if (selected) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-gray-900 bg-white p-4">
        <div className="min-w-0">
          <p className="text-sm text-gray-500">{selected.code}</p>
          <p className="truncate font-semibold text-gray-900">{selected.name}</p>
          <p className="text-sm text-gray-500">Birim: {selected.unit}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            onSelect(null);
            setTerm("");
            setResults([]);
            setSearched(false);
          }}
          className="shrink-0 rounded-lg border border-gray-300 px-3 py-2 text-sm"
        >
          Değiştir
        </button>
      </div>
    );
  }

  const showResults = term.trim().length >= 2;

  return (
    <div className="space-y-2">
      <input
        type="search"
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        placeholder="Ürün kodu veya adı (en az 2 harf)"
        autoComplete="off"
        className="w-full rounded-lg border border-gray-300 px-4 py-3 text-base"
      />

      {searching && <p className="text-sm text-gray-500">Aranıyor...</p>}

      {error && (
        <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</p>
      )}

      {showResults && searched && !searching && !error && results.length === 0 && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          Ürün bulunamadı. Kodu veya adı kontrol edin.
        </p>
      )}

      {showResults && results.length > 0 && (
        <ul className="divide-y rounded-lg border bg-white">
          {results.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => onSelect(p)}
                className="w-full px-4 py-3 text-left active:bg-gray-100"
              >
                <span className="block text-sm text-gray-500">{p.code}</span>
                <span className="block font-medium text-gray-900">{p.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
