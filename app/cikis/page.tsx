"use client";

import PageShell from "../../components/PageShell";
import StockForm from "../../components/StockForm";

export default function Page() {
  return (
    <PageShell title="Stok Çıkış">
      {(profile) => <StockForm mode="cikis" profile={profile} />}
    </PageShell>
  );
}
