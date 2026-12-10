import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  AuthStatusInfo,
  AuthUser,
  BIDANG_PEMBUAT_OPTIONS,
  BidangPembuatSpd,
} from '../types/spd';
import {
  loginUserByBidang,
  setGoogleBidangSession,
  setupInitialAdminCode,
  setupInitialUser,
  verifyAdminCode,
} from '../utils/adminAuth';
import {
  auth,
  isBootstrapAdminEmail,
  signInWithGooglePopup,
  subscribeFirebaseAuth,
} from '../firebase';
import { resolveGoogleAccessForCurrentUser } from '../utils/firestoreDb';

export type LoginModeTab = 'user' | 'admin';

interface LoginModalProps {
  isOpen: boolean;
  fullPage?: boolean;
  initialMode?: LoginModeTab;
  authStatus: AuthStatusInfo;
  targetDescription?: string;
  onUserSuccess: (user: AuthUser) => void;
  onAdminSuccess: () => void;
  onRefreshAuthStatus?: () => void;
  onCancel?: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  fullPage = false,
  initialMode = 'user',
  authStatus,
  targetDescription,
  onUserSuccess,
  onAdminSuccess,
  onRefreshAuthStatus,
  onCancel,
}) => {
  const [mode, setMode] = useState<LoginModeTab>(initialMode);
  const [showInitialUserSetup, setShowInitialUserSetup] = useState(false);

  // User login state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Initial user setup state (only when hasUsers === false)
  const [setupUsername, setSetupUsername] = useState('');
  const [setupFullName, setSetupFullName] = useState('');
  const [setupBidang, setSetupBidang] = useState<BidangPembuatSpd>('Sekretariat');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirmPassword, setSetupConfirmPassword] = useState('');

  // Admin login state
  const [adminName, setAdminName] = useState('Administrator');
  const [adminCode, setAdminCode] = useState('');
  const [adminConfirmCode, setAdminConfirmCode] = useState('');
  const [showAdminCode, setShowAdminCode] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');
  const [googleNotice, setGoogleNotice] = useState('');
  const [googleBusy, setGoogleBusy] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(
    () => auth.currentUser
  );
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const usernameInputRef = useRef<HTMLInputElement | null>(null);
  const adminInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return subscribeFirebaseAuth((fbUser) => {
      setFirebaseUser(fbUser);
    });
  }, []);

  useEffect(() => {
    setMode(initialMode);
    setErrorMsg('');
    setGoogleNotice('');
    setRemainingAttempts(null);
  }, [initialMode, isOpen]);

  useEffect(() => {
    if (!authStatus.hasUsers) {
      setShowInitialUserSetup(true);
    } else {
      setShowInitialUserSetup(false);
    }
  }, [authStatus.hasUsers]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      if (mode === 'admin') {
        adminInputRef.current?.focus();
      } else {
        usernameInputRef.current?.focus();
      }
    }, 50);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !fullPage && onCancel) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, mode, fullPage, onCancel]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const interval = window.setInterval(() => {
      setCooldownSeconds((prev) => {
        if (prev <= 1) {
          setErrorMsg('');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [cooldownSeconds]);

  if (!isOpen) return null;

  const handleUserLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || cooldownSeconds > 0) return;

    if (!username.trim() || !password) {
      setErrorMsg('Username dan kata sandi wajib diisi.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    const result = await loginUserByBidang(username.trim().toLowerCase(), password);
    setSubmitting(false);

    if (result.ok && result.user) {
      setPassword('');
      setRemainingAttempts(null);
      setCooldownSeconds(0);
      onUserSuccess(result.user);
      return;
    }

    setPassword('');
    if (result.locked && result.retryAfterSeconds) {
      setCooldownSeconds(result.retryAfterSeconds);
      setRemainingAttempts(0);
    } else if (typeof result.remainingAttempts === 'number') {
      setRemainingAttempts(result.remainingAttempts);
    }
    setErrorMsg(result.message || 'Username atau kata sandi tidak sesuai.');
  };

  const handleInitialUserSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const cleanUser = setupUsername.trim().toLowerCase();
    const cleanName = setupFullName.trim();

    if (!/^[a-z0-9._-]{3,40}$/.test(cleanUser)) {
      setErrorMsg(
        'Username harus 3-40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).'
      );
      return;
    }
    if (!cleanName) {
      setErrorMsg('Nama lengkap petugas wajib diisi.');
      return;
    }
    if (setupPassword.length < 6) {
      setErrorMsg('Kata sandi minimal 6 karakter.');
      return;
    }
    if (setupPassword !== setupConfirmPassword) {
      setErrorMsg('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    const result = await setupInitialUser({
      username: cleanUser,
      fullName: cleanName,
      bidang: setupBidang,
      password: setupPassword,
    });
    setSubmitting(false);

    if (result.ok && result.user) {
      setSetupPassword('');
      setSetupConfirmPassword('');
      onRefreshAuthStatus?.();
      onUserSuccess(result.user);
      return;
    }

    setErrorMsg(result.message || 'Gagal mengaktifkan akun pengguna awal.');
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || cooldownSeconds > 0) return;

    const trimmed = adminCode.trim();
    if (!trimmed) {
      setErrorMsg('Masukkan kode akses administrator.');
      return;
    }

    if (authStatus.needsAdminSetup) {
      if (trimmed.length < 4) {
        setErrorMsg('Kode akses awal minimal 4 karakter.');
        return;
      }
      if (trimmed !== adminConfirmCode.trim()) {
        setErrorMsg('Konfirmasi kode akses administrator tidak cocok.');
        return;
      }
      setSubmitting(true);
      setErrorMsg('');
      const res = await setupInitialAdminCode(trimmed, adminName.trim() || 'Administrator');
      setSubmitting(false);
      if (res.ok) {
        setAdminCode('');
        setAdminConfirmCode('');
        onRefreshAuthStatus?.();
        onAdminSuccess();
        return;
      }
      setErrorMsg(res.message || 'Gagal mengatur kode akses awal Administrator.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    const result = await verifyAdminCode(trimmed, adminName.trim() || 'Administrator');
    setSubmitting(false);

    if (result.ok) {
      setAdminCode('');
      setRemainingAttempts(null);
      setCooldownSeconds(0);
      onAdminSuccess();
      return;
    }

    setAdminCode('');
    if (result.locked && result.retryAfterSeconds) {
      setCooldownSeconds(result.retryAfterSeconds);
      setRemainingAttempts(0);
    } else if (typeof result.remainingAttempts === 'number') {
      setRemainingAttempts(result.remainingAttempts);
    }
    setErrorMsg(
      result.message ||
        'Kode Akses Salah! Anda Tidak Memiliki Izin untuk Mengakses Menu Ini.'
    );
  };

  const handleGoogleSignIn = async (targetRole: 'user' | 'admin') => {
    if (googleBusy || submitting) return;
    setGoogleBusy(true);
    setErrorMsg('');
    setGoogleNotice('');
    try {
      const fbUser = await signInWithGooglePopup();
      setFirebaseUser(fbUser);

      if (targetRole === 'admin') {
        if (isBootstrapAdminEmail(fbUser.email)) {
          setGoogleNotice(
            `Akun Google Admin (${fbUser.email}) terhubung ke Firebase. Silakan masukkan Kode Akses / Password Admin.`
          );
          adminInputRef.current?.focus();
        } else {
          setGoogleNotice(
            `Akun Google (${fbUser.email || '-'}) terhubung. Pastikan login menggunakan akun Admin resmi atau masukkan Kode Akses Admin.`
          );
        }
        return;
      }

      const mappedUser = await resolveGoogleAccessForCurrentUser();
      if (mappedUser) {
        setGoogleBidangSession(mappedUser);
        onUserSuccess(mappedUser);
        return;
      }

      if (isBootstrapAdminEmail(fbUser.email)) {
        setMode('admin');
        setGoogleNotice(
          `Akun Google Admin (${fbUser.email}) terhubung ke Firebase. Masukkan Password Admin untuk membuka Portal Admin.`
        );
        return;
      }

      setGoogleNotice(
        `Akun Google (${fbUser.email || '-'}) terhubung ke Cloud Firebase. Minta Admin menautkan email ini di menu Akun Pengguna agar bisa masuk otomatis, atau masuk memakai Username & Kata Sandi di atas.`
      );
    } catch (err) {
      const msg =
        err instanceof Error && err.message.toLowerCase().includes('popup-closed')
          ? 'Jendela login Google ditutup sebelum selesai.'
          : 'Gagal menghubungkan akun Google Firebase. Silakan coba lagi.';
      setErrorMsg(msg);
    } finally {
      setGoogleBusy(false);
    }
  };

  const cardContent = (
    <div className="w-full max-w-md bg-white border border-slate-200/80 rounded-2xl shadow-2xl overflow-hidden">
      {/* Header */}
      <div className="px-6 pt-5 pb-4 bg-[#0B4635] text-white flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
            {mode === 'admin' ? (
              <ShieldCheck className="w-5 h-5 text-amber-300" />
            ) : (
              <Building2 className="w-5 h-5 text-emerald-100" />
            )}
          </div>
          <div>
            <h2 className="text-base font-semibold tracking-tight">
              Administrasi SPD Komidag TGX
            </h2>
            <p className="text-xs text-emerald-100/90 mt-0.5">
              {mode === 'admin'
                ? 'Masuk sebagai Administrator (Akses 4 Bidang)'
                : 'Masuk berdasarkan Bidang Kerja Anda'}
            </p>
          </div>
        </div>
        {!fullPage && onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="text-emerald-100/80 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Switcher Tabs */}
      <div className="px-6 pt-4">
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setMode('user');
              setErrorMsg('');
              setRemainingAttempts(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs rounded-lg transition-colors ${
              mode === 'user'
                ? 'bg-white text-[#0B4635] font-semibold shadow-xs'
                : 'text-slate-600 font-medium hover:text-slate-900'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            Pengguna Bidang
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('admin');
              setErrorMsg('');
              setRemainingAttempts(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs rounded-lg transition-colors ${
              mode === 'admin'
                ? 'bg-white text-[#0B4635] font-semibold shadow-xs'
                : 'text-slate-600 font-medium hover:text-slate-900'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            Administrator
          </button>
        </div>
      </div>

      <div className="p-6 pt-4 space-y-4">
        {targetDescription && (
          <div className="px-3.5 py-2 bg-slate-50 border border-slate-200/80 rounded-lg text-xs text-slate-600 flex items-center justify-between gap-2">
            <span>Tujuan setelah masuk:</span>
            <strong className="text-slate-900">{targetDescription}</strong>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5 text-xs text-red-800"
          >
            {cooldownSeconds > 0 ? (
              <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <p className="font-medium leading-relaxed">{errorMsg}</p>
              {cooldownSeconds > 0 ? (
                <p className="text-[11px] text-red-700 font-mono tabular-nums">
                  Coba lagi dalam {cooldownSeconds} detik.
                </p>
              ) : (
                remainingAttempts !== null &&
                remainingAttempts > 0 && (
                  <p className="text-[11px] text-red-700 tabular-nums">
                    Sisa percobaan: {remainingAttempts} kali.
                  </p>
                )
              )}
            </div>
          </div>
        )}

        {googleNotice && (
          <div className="px-3.5 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2 text-xs text-emerald-950">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{googleNotice}</p>
          </div>
        )}

        {mode === 'user' ? (
          showInitialUserSetup && !authStatus.hasUsers ? (
            <form onSubmit={handleInitialUserSetupSubmit} className="space-y-3.5">
              <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-lg text-xs text-emerald-950 leading-relaxed">
                <strong>Aktivasi Akun Bidang Pertama:</strong> Belum ada akun pengguna bidang terdaftar. Buat akun pengguna pertama Anda, atau masuk via tab <strong>Administrator</strong> untuk membuat akun bagi seluruh bidang.
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Bidang Kerja <span className="text-red-600">*</span>
                </label>
                <select
                  value={setupBidang}
                  onChange={(e) => setSetupBidang(e.target.value as BidangPembuatSpd)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                >
                  {BIDANG_PEMBUAT_OPTIONS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Username <span className="text-red-600">*</span>
                  </label>
                  <input
                    ref={usernameInputRef}
                    type="text"
                    required
                    value={setupUsername}
                    onChange={(e) => setSetupUsername(e.target.value)}
                    placeholder="cth: sekretariat1"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Lengkap <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={setupFullName}
                    onChange={(e) => setSetupFullName(e.target.value)}
                    placeholder="Nama petugas"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Kata Sandi <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="password"
                    required
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    placeholder="Min. 6 karakter"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Ulangi Sandi <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="password"
                    required
                    value={setupConfirmPassword}
                    onChange={(e) => setSetupConfirmPassword(e.target.value)}
                    placeholder="Ulangi kata sandi"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                {!fullPage && onCancel && (
                  <button
                    type="button"
                    onClick={onCancel}
                    className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-50 transition-colors"
                >
                  {submitting ? 'Memproses...' : 'Aktifkan & Masuk'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleUserLoginSubmit} className="space-y-3.5">
              <div>
                <label
                  htmlFor="login-username"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Username Akun Bidang
                </label>
                <input
                  ref={usernameInputRef}
                  id="login-username"
                  type="text"
                  required
                  value={username}
                  disabled={submitting || cooldownSeconds > 0}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  placeholder="Masukkan username Anda"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] disabled:bg-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Kata Sandi
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    disabled={submitting || cooldownSeconds > 0}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    placeholder="Masukkan kata sandi"
                    className="w-full pl-3.5 pr-10 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] disabled:bg-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                    aria-label={showPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="px-3 py-2 bg-slate-50 border border-slate-200/80 rounded-lg text-[11px] text-slate-500 leading-relaxed">
                Sistem akan mengenali bidang kerja secara otomatis setelah login. Belum memiliki akun? Hubungi <strong>Administrator</strong>.
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                {!fullPage && onCancel && (
                  <button
                    type="button"
                    onClick={onCancel}
                    className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  disabled={submitting || cooldownSeconds > 0}
                  className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-50 transition-colors"
                >
                  {submitting ? 'Memeriksa...' : 'Masuk'}
                </button>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-2">
                <button
                  type="button"
                  disabled={googleBusy || submitting}
                  onClick={() => void handleGoogleSignIn('user')}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
                >
                  <span className="w-4 h-4 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                    G
                  </span>
                  {googleBusy
                    ? 'Menghubungkan Google Firebase...'
                    : firebaseUser?.email
                    ? `Masuk Google (${firebaseUser.email})`
                    : 'Masuk dengan Akun Google (Firebase)'}
                </button>
              </div>
            </form>
          )
        ) : (
          <form onSubmit={handleAdminSubmit} className="space-y-3.5">
            {authStatus.needsAdminSetup && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-950">
                Belum ada kode akses Administrator. Tentukan kode akses awal Anda untuk mengamankan portal Administrator.
              </div>
            )}

            <div>
              <label
                htmlFor="login-admin-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Nama Petugas Administrator
              </label>
              <input
                id="login-admin-name"
                type="text"
                value={adminName}
                disabled={submitting}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="Administrator"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] disabled:bg-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="login-admin-code"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {authStatus.needsAdminSetup
                  ? 'Buat Kode Akses Administrator Baru'
                  : 'Kode Akses Administrator'}
              </label>
              <div className="relative">
                <input
                  ref={adminInputRef}
                  id="login-admin-code"
                  type={showAdminCode ? 'text' : 'password'}
                  required
                  value={adminCode}
                  disabled={submitting || cooldownSeconds > 0}
                  onChange={(e) => setAdminCode(e.target.value)}
                  autoComplete="current-password"
                  placeholder="Masukkan PIN / kode akses admin"
                  className="w-full pl-3.5 pr-10 py-2 text-sm tracking-widest border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] disabled:bg-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setShowAdminCode((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                  aria-label="Lihat kode"
                >
                  {showAdminCode ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {authStatus.needsAdminSetup && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Konfirmasi Kode Akses Administrator
                </label>
                <input
                  type="password"
                  required
                  value={adminConfirmCode}
                  disabled={submitting}
                  onChange={(e) => setAdminConfirmCode(e.target.value)}
                  placeholder="Ulangi kode akses admin"
                  className="w-full px-3.5 py-2 text-sm tracking-widest border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
                />
              </div>
            )}

            {firebaseUser && isBootstrapAdminEmail(firebaseUser.email) ? (
              <div className="px-3 py-2 bg-emerald-50/80 border border-emerald-200 rounded-lg text-[11px] text-emerald-950 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Google Firebase Admin terhubung: <strong>{firebaseUser.email}</strong>
                </span>
              </div>
            ) : (
              <button
                type="button"
                disabled={googleBusy || submitting}
                onClick={() => void handleGoogleSignIn('admin')}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-50 transition-colors"
              >
                <span className="w-4 h-4 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                  G
                </span>
                {googleBusy
                  ? 'Menghubungkan Google...'
                  : 'Hubungkan Google Firebase Admin (Opsional)'}
              </button>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              {!fullPage && onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Batal
                </button>
              )}
              <button
                type="submit"
                disabled={submitting || cooldownSeconds > 0}
                className="px-5 py-2.5 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-50 transition-colors"
              >
                {submitting
                  ? 'Memeriksa...'
                  : authStatus.needsAdminSetup
                  ? 'Simpan & Masuk Admin'
                  : 'Masuk Admin'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );

  if (fullPage) {
    return (
      <div className="min-h-screen bg-[#F6F8FA] flex flex-col items-center justify-center p-4">
        {cardContent}
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="mt-4 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors"
          >
            ← Kembali ke Halaman Utama
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      {cardContent}
    </div>
  );
};
