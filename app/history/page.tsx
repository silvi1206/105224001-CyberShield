import { Suspense } from "react";
import Link from "next/link";
import { daftarAnalysesPublik } from "@/lib/layanan/analyses";
import HistoryListClient from "@/app/history/HistoryListClient";
import KartuCuaca from "@/components/KartuCuaca";

export default async function HistoryPage() {
  const { items, diambilPada } = await daftarAnalysesPublik();
  const waktuWib = new Date(diambilPada).toLocaleTimeString("id-ID", {
    timeZone: "Asia/Jakarta",
  });

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-2 text-xs font-medium text-slate-500"
      >
        <Link href="/" className="hover:text-slate-900 transition-colors">
          Beranda
        </Link>
        <span>/</span>
        <span className="text-[#D96C8A] font-bold">Riwayat Analisis</span>
      </nav>

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#F1DDE3]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#F8E5EB] text-[#A64463] border border-[#F1DDE3] shadow-2xs">
              <span>🗄️</span>
              <span>PostgreSQL Database Persistence</span>
            </span>
            <span className="text-xs font-semibold text-slate-500">
              {items.length} Analisis Tersimpan
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#29242A] tracking-tight">
            Riwayat Analisis <span className="text-[#D96C8A]">Keamanan</span>
          </h1>
          <p className="text-sm text-slate-600">
            Daftar hasil analisis URL yang tersimpan di PostgreSQL beserta relasi indikator keamanan dan bukti integritas kriptografi.
          </p>
          <p className="text-xs font-mono text-slate-500 pt-1">
            Data diambil pukul {waktuWib} WIB
          </p>
          <Suspense
            fallback={
              <p className="mt-2 text-xs text-slate-500 italic">
                Memuat suhu kampus…
              </p>
            }
          >
            <KartuCuaca />
          </Suspense>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/analyze"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white bg-[#D96C8A] hover:bg-[#C65373] shadow-md shadow-[#F1DDE3]/80 transition-all active:scale-[0.99]"
          >
            <span>+ Analisis URL Baru</span>
          </Link>
        </div>
      </div>

      {/* Interactive Search & List */}
      <HistoryListClient initialRecords={items} />
    </div>
  );
}
