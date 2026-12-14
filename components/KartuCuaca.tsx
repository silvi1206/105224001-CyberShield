import { ambilCuaca } from "@/lib/eksternal/cuaca";

function formatJamWib(waktu: string): string {
  const tIndex = waktu.indexOf("T");
  if (tIndex !== -1 && waktu.length >= tIndex + 6) {
    return waktu.slice(tIndex + 1, tIndex + 6);
  }
  return waktu;
}

/**
 * Server Component async untuk menampilkan suhu terkini di sekitar kampus.
 * Sengaja tidak di-cache agar selalu mencerminkan kondisi cuaca terbaru
 * dan menangani kegagalan layanan eksternal secara anggun (partial degradation).
 */
export default async function KartuCuaca() {
  const cuaca = await ambilCuaca();

  if (!cuaca) {
    return (
      <p
        role="status"
        className="mt-2 inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900"
      >
        <span aria-hidden="true">⚠</span>
        <span>Data suhu kampus belum tersedia. Katalog tetap dapat digunakan.</span>
      </p>
    );
  }

  const jam = formatJamWib(cuaca.waktu);

  return (
    <p className="mt-2 inline-flex items-center gap-2 rounded-xl border border-[#F1DDE3] bg-[#FFF8FA] px-3.5 py-2 text-xs font-medium text-slate-700">
      <span aria-hidden="true">🌤️</span>
      <span>
        Suhu di sekitar kampus:{" "}
        <strong className="font-bold text-[#A64463]">{cuaca.suhuC} °C</strong>{" "}
        (data pukul {jam} WIB, sumber Open-Meteo)
      </span>
    </p>
  );
}
