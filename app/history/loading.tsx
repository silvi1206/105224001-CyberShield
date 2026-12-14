export default function HistoryLoading() {
  return (
    <main
      aria-busy="true"
      className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8"
    >
      <span className="sr-only">Memuat katalog…</span>

      {/* Breadcrumb skeleton */}
      <div className="h-4 w-40 rounded bg-slate-200 animate-pulse" />

      {/* Header skeleton */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#F1DDE3]">
        <div className="space-y-3 flex-1">
          <div className="flex items-center gap-2">
            <div className="h-6 w-52 rounded-full bg-[#F8E5EB] animate-pulse" />
            <div className="h-4 w-28 rounded bg-slate-200 animate-pulse" />
          </div>
          <div className="h-9 w-72 rounded-lg bg-slate-200 animate-pulse" />
          <div className="h-4 w-full max-w-xl rounded bg-slate-200 animate-pulse" />
          <div className="h-3.5 w-48 rounded bg-slate-200 animate-pulse" />
          <div className="h-8 w-80 rounded-xl bg-[#F8E5EB]/70 animate-pulse" />
        </div>
        <div className="h-10 w-44 rounded-xl bg-[#F8E5EB] animate-pulse shrink-0" />
      </div>

      {/* Search & stats bar skeleton */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="h-10 w-full sm:w-80 rounded-xl bg-slate-200 animate-pulse" />
        <div className="flex items-center gap-2">
          <div className="h-8 w-20 rounded-lg bg-slate-200 animate-pulse" />
          <div className="h-8 w-24 rounded-lg bg-slate-200 animate-pulse" />
        </div>
      </div>

      {/* Analysis cards skeleton (vertical stack matching HistoryListClient) */}
      <div className="space-y-4">
        {[1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="p-5 sm:p-6 rounded-2xl bg-white border border-[#F1DDE3] shadow-xs animate-pulse"
          >
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
              <div className="space-y-3 flex-1">
                <div className="flex items-center gap-2">
                  <div className="h-5 w-24 rounded-full bg-slate-200" />
                  <div className="h-4 w-32 rounded bg-slate-200" />
                  <div className="h-5 w-28 rounded-md bg-slate-200" />
                </div>
                <div className="h-6 w-3/4 rounded bg-slate-200" />
                <div className="h-4 w-full max-w-2xl rounded bg-slate-200" />
                <div className="h-3 w-64 rounded bg-slate-200" />
              </div>
              <div className="flex sm:flex-col items-center sm:items-end justify-between gap-3 shrink-0">
                <div className="h-10 w-20 rounded bg-slate-200" />
                <div className="h-9 w-40 rounded-xl bg-[#F8E5EB]" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
