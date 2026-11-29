"use client";

import PageShell from "../../components/PageShell";
import StockForm from "../../components/StockForm";

export default function Page() {
  return (
    <PageShell title="Stok Giriş">
      {(profile) => <StockForm mode="giris" profile={profile} />}
    </PageShell>
  );
}
