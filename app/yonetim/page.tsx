"use client";

import PageShell from "../../components/PageShell";

export default function Page() {
  return (
    <PageShell title="Yönetim" requireRole="sorumlu">
      {() => (
        <p className="rounded-lg border bg-white p-4 text-center text-gray-600">
          Yönetim ekranı (kritik stoklar, bekleyen transferler, sayım onayları) bir sonraki adımlarda yapılacak.
        </p>
      )}
    </PageShell>
  );
}
