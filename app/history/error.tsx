"use client";

import { useEffect } from "react";

export default function HistoryError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error("galat katalog", error.digest);
  }, [error]);

  return (
    <main
      role="alert"
      className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16"
    >
      <div className="p-8 rounded-2xl bg-white border border-rose-200 shadow-xs text-center space-y-4">
        <div
          aria-hidden="true"
          className="w-14 h-14 mx-auto rounded-full bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center text-2xl font-bold"
        >
          ⚠
        </div>
        <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
          Katalog gagal dimuat
        </h1>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Periksa koneksi Anda, lalu coba lagi.
        </p>
        <div className="pt-2">
          <button
            type="button"
            onClick={() => retry()}
            className="px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white bg-[#D96C8A] hover:bg-[#C65373] shadow-xs transition-colors cursor-pointer"
          >
            Coba lagi
          </button>
        </div>
      </div>
    </main>
  );
}
