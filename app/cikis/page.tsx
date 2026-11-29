"use client";

import PageShell from "../../components/PageShell";

export default function Page() {
  return (
    <PageShell title="Stok Çıkış">
      {() => (
        <p className="rounded-lg border bg-white p-4 text-center text-gray-600">
          Bu ekran bir sonraki adımda yapılacak.
        </p>
      )}
    </PageShell>
  );
}
