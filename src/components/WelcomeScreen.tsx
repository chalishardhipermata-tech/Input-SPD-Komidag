import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Info,
  LogIn,
  LogOut,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { AuthUser } from '../types/spd';

interface WelcomeScreenProps {
  adminUnlocked?: boolean;
  currentUser?: AuthUser | null;
  onOpenLogin: () => void;
  onGoDashboard?: () => void;
  onLogout?: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  adminUnlocked = false,
  currentUser = null,
  onOpenLogin,
  onGoDashboard,
  onLogout,
}) => {
  const [descriptionOpen, setDescriptionOpen] = useState(false);

  useEffect(() => {
    if (!descriptionOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDescriptionOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [descriptionOpen]);

  return (
    <div className="relative min-h-[100dvh] w-full flex flex-col bg-white overflow-x-hidden">
      {/* ====================================================================
          TAMPILAN KHUSUS MOBILE & TABLET (< 1024px)
          Menggunakan gambar referensi mobile yang diupload dengan proporsi
          asli, latar menyatu penuh, tombol ramah sentuhan, & animasi halus
         ==================================================================== */}
      <div
        className="lg:hidden relative min-h-[100dvh] w-full flex items-center justify-center overflow-x-hidden"
        style={{
          background:
            'linear-gradient(to bottom, #133c2f 0%, #768e87 11.2%, #bec9c6 22.3%, #ecefee 33.5%, #ffffff 44.6%, #ffffff 77.6%, #416157 77.7%, #718a82 87.1%, #b4c1bd 100%)',
        }}
      >
        <div
          className="relative w-full flex justify-center"
          style={{
            background:
              'linear-gradient(to bottom, #133c2f 0%, #768e87 11.2%, #bec9c6 22.3%, #ecefee 33.5%, #ffffff 44.6%, #ffffff 77.6%, #416157 77.7%, #718a82 87.1%, #b4c1bd 100%)',
          }}
        >
          {/* Elemen dekoratif halus bergerak perlahan di latar belakang */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-16 top-[12%] w-56 h-56 rounded-full bg-emerald-200/20 blur-3xl spd-animate-float-slow"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 bottom-[12%] w-56 h-56 rounded-full bg-amber-200/20 blur-3xl spd-animate-float-reverse"
          />

          {/* Kanvas gambar referensi proporsional (414x896) tanpa terpotong atau gepeng */}
          <div className="relative w-[min(100%,max(320px,calc(100dvh*414/896)))] aspect-[414/896] select-none overflow-hidden">
            <img
              src="/assets/aistudio/Brown_Minimalist_Pet_Shop_App_Login_Page_Mobile_Prototype_a927e44c.png"
              alt="Sistem Administrasi SPD - Surat Perjalanan Dinas - Dinas Koperasi dan Usaha Mikro dan Perdagangan Kabupaten Trenggalek"
              className="w-full h-full object-contain block spd-animate-hero"
              draggable={false}
              referrerPolicy="no-referrer"
            />

            {/* Sapuan cahaya halus sekali saat awal muat */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent spd-animate-sweep"
            />

            {/* Tombol Deskripsi Aplikasi di pojok kanan atas (mudah disentuh jari >= 44px) */}
            <div className="absolute top-[3.2%] right-[4.8%] z-10">
              <button
                type="button"
                onClick={() => setDescriptionOpen(true)}
                aria-label="Deskripsi Aplikasi"
                title="Lihat Deskripsi Aplikasi"
                style={{ animationDelay: '200ms' }}
                className="spd-animate-fade-down inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-full cursor-pointer bg-[#f0f0f0]/95 hover:bg-white text-[#0c3629] text-xs font-semibold shadow-md ring-1 ring-white/50 hover:scale-[1.04] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white transition-all duration-200 ease-out whitespace-nowrap"
              >
                <Info className="w-3.5 h-3.5 text-[#0c3629] shrink-0" />
                <span>Deskripsi Aplikasi</span>
              </button>
            </div>

            {/* Tombol Utama LOGIN di area terbuka tengah-bawah tepat di atas aksen kuning */}
            <div className="absolute inset-x-0 top-[68.5%] -translate-y-1/2 z-10 flex justify-center px-6">
              <button
                type="button"
                onClick={onOpenLogin}
                aria-label="Login Pengguna dan Admin"
                title="Masuk ke Sistem sebagai Pengguna Bidang atau Administrator"
                style={{ animationDelay: '300ms' }}
                className="group relative overflow-hidden spd-animate-fade-up inline-flex items-center justify-center gap-2 min-h-[48px] min-w-[210px] sm:min-w-[232px] px-8 py-3 rounded-full cursor-pointer bg-[#ffd322] hover:bg-[#facc15] text-[#0c3629] text-sm font-bold tracking-[0.06em] shadow-lg ring-1 ring-[#0c3629]/15 hover:scale-[1.04] hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(255,211,34,0.45)] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0c3629] transition-all duration-200 ease-out whitespace-nowrap"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700 ease-out bg-gradient-to-r from-transparent via-white/45 to-transparent"
                />
                <LogIn className="relative w-4 h-4 text-[#0c3629] transition-transform duration-200 group-hover:translate-x-0.5 shrink-0" />
                <span className="relative">LOGIN</span>
              </button>
            </div>

            {/* Status Sesi Aktif pada pita hijau bawah apabila sudah masuk */}
            {(currentUser || adminUnlocked) && (
              <div className="absolute inset-x-0 top-[81%] bottom-[2.5%] z-10 flex flex-col items-center justify-center px-4">
                <div
                  style={{ animationDelay: '380ms' }}
                  className="spd-animate-fade-up w-full max-w-xs bg-[#0c3629]/85 backdrop-blur-sm border border-white/15 rounded-2xl px-3.5 py-3 shadow-lg flex flex-col items-center gap-2.5 text-center"
                >
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-50 leading-snug">
                    {adminUnlocked ? (
                      <ShieldCheck className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    ) : (
                      <UserCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    )}
                    <span className="truncate max-w-[230px]">
                      <strong className="text-white">
                        {adminUnlocked
                          ? 'Administrator (Seluruh Bidang)'
                          : `${currentUser?.fullName} · ${currentUser?.bidang}`}
                      </strong>
                    </span>
                  </span>

                  <div className="flex items-center justify-center gap-2.5 w-full">
                    {onGoDashboard && (
                      <button
                        type="button"
                        onClick={onGoDashboard}
                        className="group flex-1 inline-flex items-center justify-center gap-1.5 px-3 min-h-[44px] rounded-xl bg-[#ffd322] hover:bg-[#facc15] active:scale-[0.96] text-[#0c3629] text-xs font-bold transition-all duration-200 ease-out whitespace-nowrap shadow-sm"
                      >
                        <span>Dashboard</span>
                        <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                      </button>
                    )}

                    {onLogout && (
                      <button
                        type="button"
                        onClick={onLogout}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] rounded-xl bg-white/15 hover:bg-white/25 active:scale-[0.96] text-white text-xs font-medium transition-all duration-200 ease-out whitespace-nowrap"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Keluar</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ====================================================================
          TAMPILAN KHUSUS LAPTOP & DESKTOP (>= 1024px)
          Dipertahankan sesuai desain awal versi desktop yang sudah ada
         ==================================================================== */}
      <div className="hidden lg:flex flex-1 flex-col w-full">
        {/* Spacer atas putih dengan animasi gradasi lembut menyatu dengan bagian atas gambar */}
        <div className="relative flex-1 spd-animate-gradient-light overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 right-[-6%] w-72 h-72 rounded-full bg-emerald-100/45 blur-3xl spd-animate-float-slow"
          />
        </div>

        {/* Area 16:9 proporsional dengan latar samping menyatu (putih atas, hijau #0c3629 bawah) */}
        <div
          className="relative w-full flex justify-center overflow-hidden"
          style={{
            background: 'linear-gradient(to bottom, #ffffff 85.93%, #0c3629 85.93%)',
          }}
        >
          {/* Elemen dekoratif ambient halus di area samping & bawah */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[85.93%] overflow-hidden"
          >
            <div className="absolute -left-24 top-1/4 w-64 h-64 rounded-full bg-emerald-100/35 blur-3xl spd-animate-float-slow" />
            <div className="absolute -right-24 bottom-12 w-72 h-72 rounded-full bg-amber-100/35 blur-3xl spd-animate-float-reverse" />
          </div>

          <div className="@container relative w-full max-w-[1920px] aspect-video select-none overflow-hidden">
            <img
              src="/assets/aistudio/Cokelat_Kuno_Kolase_Tempat_Wisata_Presentasi__2__8e77fb0d.png"
              alt="Sistem Administrasi SPD - Surat Perjalanan Dinas - Dinas Koperasi dan Usaha Mikro dan Perdagangan Kabupaten Trenggalek"
              className="w-full h-full object-contain block spd-animate-hero"
              draggable={false}
              referrerPolicy="no-referrer"
            />

            {/* Sapuan cahaya halus sekali saat awal muat */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/30 to-transparent spd-animate-sweep"
            />

            {/* Aksen halo lembut di area pita hijau bawah */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-[6%] bottom-[2%] w-[18%] h-[11%] rounded-full bg-emerald-300/10 blur-xl spd-animate-float-slow"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-[8%] bottom-[1.5%] w-[14%] h-[9%] rounded-full bg-amber-300/10 blur-xl spd-animate-float-reverse"
            />

            {/* Tombol Interaktif: Deskripsi Aplikasi (pill abu-abu di pojok kanan atas) */}
            <button
              type="button"
              onClick={() => setDescriptionOpen(true)}
              aria-label="Deskripsi Aplikasi"
              title="Lihat Deskripsi Aplikasi"
              style={{ animationDelay: '220ms' }}
              className="spd-animate-fade-down flex items-center justify-center px-[0.4cqw] absolute left-[85.78%] top-[8.52%] w-[9.01%] h-[3.70%] rounded-full cursor-pointer bg-transparent hover:bg-[#0c3629]/12 hover:ring-2 hover:ring-[#0c3629]/40 hover:scale-[1.04] hover:shadow-sm active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0c3629] transition-all duration-200 ease-out"
            >
              <span className="text-[#0c3629] font-semibold tracking-[0.01em] text-[0.68cqw] leading-none whitespace-nowrap">
                Deskripsi Aplikasi
              </span>
            </button>

            {/* Tombol Interaktif: Login Pengguna & Admin (pill kuning di tengah) */}
            <button
              type="button"
              onClick={onOpenLogin}
              aria-label="Login Pengguna dan Admin"
              title="Masuk ke Sistem sebagai Pengguna Bidang atau Administrator"
              style={{ animationDelay: '340ms' }}
              className="group overflow-hidden spd-animate-fade-up flex items-center justify-center px-[0.4cqw] absolute left-[46.20%] top-[55.65%] w-[7.60%] h-[3.24%] rounded-full cursor-pointer bg-transparent hover:bg-white/25 hover:ring-2 hover:ring-[#0c3629]/60 hover:scale-[1.06] hover:shadow-[0_0_20px_rgba(255,211,34,0.45)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0c3629] transition-all duration-200 ease-out"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700 ease-out bg-gradient-to-r from-transparent via-white/45 to-transparent"
              />
              <span className="relative text-[#0c3629] font-bold tracking-[0.04em] text-[0.78cqw] leading-none whitespace-nowrap">
                LOGIN
              </span>
            </button>
          </div>
        </div>

        {/* Status sesi di spacer bawah hijau #0c3629 */}
        <div className="relative flex-1 spd-animate-gradient-dark w-full flex flex-col items-center justify-start overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-16 -bottom-20 w-56 h-56 rounded-full border border-emerald-400/15 bg-emerald-400/5 blur-xl spd-animate-float-slow"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -bottom-16 w-48 h-48 rounded-full border border-amber-300/15 bg-amber-300/5 blur-xl spd-animate-float-reverse"
          />

          {(currentUser || adminUnlocked) && (
            <div
              style={{ animationDelay: '380ms' }}
              className="relative z-10 spd-animate-fade-up px-4 py-3 flex flex-wrap items-center justify-center gap-3 text-xs text-emerald-100/90"
            >
              <span className="inline-flex items-center gap-1.5">
                {adminUnlocked ? (
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-300" />
                ) : (
                  <UserCheck className="w-3.5 h-3.5 text-emerald-300" />
                )}
                <span>
                  Masuk sebagai:{' '}
                  <strong className="text-white">
                    {adminUnlocked
                      ? 'Administrator (Seluruh Bidang)'
                      : `${currentUser?.fullName} · ${currentUser?.bidang}`}
                  </strong>
                </span>
              </span>

              {onGoDashboard && (
                <button
                  type="button"
                  onClick={onGoDashboard}
                  className="group inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#ffd322] hover:bg-[#facc15] hover:scale-[1.03] active:scale-[0.96] text-[#0c3629] font-semibold transition-all duration-200 ease-out whitespace-nowrap shadow-sm"
                >
                  <span>Buka Dashboard</span>
                  <ArrowRight className="w-3 h-3 transition-transform duration-200 group-hover:translate-x-0.5" />
                </button>
              )}

              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 hover:scale-[1.03] active:scale-[0.96] text-white font-medium transition-all duration-200 ease-out whitespace-nowrap"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Keluar</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Modal Pop-up Deskripsi Aplikasi */}
      {descriptionOpen && (
        <div
          className="spd-animate-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[3px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="app-description-title"
          onClick={() => setDescriptionOpen(false)}
        >
          <div
            className="spd-animate-modal-panel w-full max-w-lg max-h-[90dvh] flex flex-col bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Modal */}
            <div className="px-5 sm:px-6 py-4 bg-[#0c3629] text-white flex items-start justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/12 border border-white/15 flex items-center justify-center shrink-0">
                  <Info className="w-5 h-5 text-[#ffd322]" />
                </div>
                <div>
                  <h2
                    id="app-description-title"
                    className="text-base font-bold tracking-tight text-white"
                  >
                    Sistem Administrasi SPD
                  </h2>
                  <p className="text-xs text-emerald-100/85 mt-0.5">
                    Dinas Koperasi dan Usaha Mikro dan Perdagangan Kabupaten Trenggalek
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDescriptionOpen(false)}
                aria-label="Tutup deskripsi aplikasi"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-emerald-100/80 hover:text-white hover:bg-white/10 active:scale-[0.93] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Isi Deskripsi */}
            <div className="px-5 sm:px-6 py-5 space-y-3.5 text-sm text-slate-700 leading-relaxed overflow-y-auto">
              <p style={{ animationDelay: '60ms' }} className="spd-animate-fade-up">
                <strong className="font-semibold text-[#0c3629]">
                  Sistem Administrasi SPD
                </strong>{' '}
                adalah aplikasi berbasis web yang dirancang untuk mempermudah pengelolaan
                administrasi Surat Perjalanan Dinas (SPD) di lingkungan Dinas Koperasi dan
                Usaha Mikro dan Perdagangan Kabupaten Trenggalek.
              </p>
              <p style={{ animationDelay: '120ms' }} className="spd-animate-fade-up">
                Aplikasi ini menyediakan fasilitas pembuatan, pengelolaan, penyimpanan, dan
                ekspor dokumen SPD secara digital, dengan sistem login dan hak akses
                berdasarkan bidang kerja.
              </p>
              <p style={{ animationDelay: '180ms' }} className="spd-animate-fade-up">
                Admin dapat mengelola seluruh data, sedangkan pengguna hanya dapat mengakses
                data sesuai bidang masing-masing.
              </p>
              <p
                style={{ animationDelay: '240ms' }}
                className="spd-animate-fade-up pt-1 font-medium text-[#0c3629]"
              >
                Tujuannya adalah mewujudkan administrasi perjalanan dinas yang lebih efektif,
                efisien, tertib, aman, dan terintegrasi.
              </p>
            </div>

            {/* Footer Modal */}
            <div className="px-5 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200/80 flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={() => setDescriptionOpen(false)}
                className="px-5 min-h-[44px] sm:min-h-[36px] text-xs font-semibold text-white bg-[#0c3629] hover:bg-[#08291f] hover:scale-[1.03] active:scale-[0.96] rounded-lg transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0c3629]/40"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
