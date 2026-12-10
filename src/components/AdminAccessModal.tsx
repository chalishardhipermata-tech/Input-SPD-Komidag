import React, { useEffect, useRef, useState } from 'react';
import { Lock, AlertCircle, X, ShieldAlert, CheckCircle2 } from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { setupInitialAdminCode, verifyAdminCode } from '../utils/adminAuth';
import {
  auth,
  isBootstrapAdminEmail,
  signInWithGooglePopup,
  subscribeFirebaseAuth,
} from '../firebase';

interface AdminAccessModalProps {
  isOpen: boolean;
  needsAdminSetup?: boolean;
  targetMenuLabel: string;
  onSuccess: () => void;
  onCancel: () => void;
}

export const AdminAccessModal: React.FC<AdminAccessModalProps> = ({
  isOpen,
  needsAdminSetup = false,
  targetMenuLabel,
  onSuccess,
  onCancel,
}) => {
  const [adminName, setAdminName] = useState('Administrator');
  const [code, setCode] = useState('');
  const [confirmCode, setConfirmCode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(
    () => auth.currentUser
  );
  const [googleBusy, setGoogleBusy] = useState(false);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return subscribeFirebaseAuth((fbUser) => {
      setFirebaseUser(fbUser);
    });
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setCode('');
      setErrorMsg('');
      setRemainingAttempts(null);
      setSubmitting(false);
      return;
    }

    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 40);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onCancel]);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || cooldownSeconds > 0) return;

    const trimmed = code.trim();
    if (!trimmed) {
      setErrorMsg('Masukkan kode akses untuk melanjutkan.');
      inputRef.current?.focus();
      return;
    }

    if (needsAdminSetup) {
      if (trimmed.length < 4) {
        setErrorMsg('Kode akses awal minimal 4 karakter.');
        return;
      }
      if (trimmed !== confirmCode.trim()) {
        setErrorMsg('Konfirmasi kode akses tidak cocok.');
        return;
      }
      setSubmitting(true);
      setErrorMsg('');
      const setupRes = await setupInitialAdminCode(
        trimmed,
        adminName.trim() || 'Administrator'
      );
      setSubmitting(false);
      if (setupRes.ok) {
        setCode('');
        setConfirmCode('');
        onSuccess();
        return;
      }
      setErrorMsg(setupRes.message || 'Gagal mengatur kode akses awal Administrator.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');

    const result = await verifyAdminCode(trimmed, adminName.trim() || 'Administrator');
    setSubmitting(false);

    if (result.ok) {
      setCode('');
      setRemainingAttempts(null);
      setCooldownSeconds(0);
      onSuccess();
      return;
    }

    setCode('');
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
    inputRef.current?.focus();
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-access-modal-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200/80 rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-4 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0B4635] text-white flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="admin-access-modal-title"
                className="text-sm font-semibold text-slate-900"
              >
                Akses Khusus Administrator
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Masukkan kode akses untuk melanjutkan.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 transition-colors"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="px-3.5 py-2.5 bg-slate-50/80 border border-slate-200/80 rounded-lg flex items-center justify-between text-xs">
            <span className="text-slate-500">Menu tujuan</span>
            <span className="font-semibold text-slate-900">{targetMenuLabel}</span>
          </div>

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
                      Sisa percobaan sebelum penguncian sementara: {remainingAttempts} kali.
                    </p>
                  )
                )}
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="admin-name-input"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Nama Petugas / Administrator
            </label>
            <input
              id="admin-name-input"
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
              htmlFor="admin-access-code-input"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              {needsAdminSetup
                ? 'Buat Kode Akses Administrator Baru'
                : 'Kode Akses Administrator'}
            </label>
            <input
              ref={inputRef}
              id="admin-access-code-input"
              type="password"
              value={code}
              disabled={submitting || cooldownSeconds > 0}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="current-password"
              placeholder="Masukkan PIN atau kata sandi khusus"
              className="w-full px-3.5 py-2.5 text-sm tracking-widest border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>

          {needsAdminSetup && (
            <div>
              <label
                htmlFor="admin-access-confirm-input"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Konfirmasi Kode Akses Baru
              </label>
              <input
                id="admin-access-confirm-input"
                type="password"
                value={confirmCode}
                disabled={submitting}
                onChange={(e) => setConfirmCode(e.target.value)}
                placeholder="Ulangi PIN / kata sandi"
                className="w-full px-3.5 py-2.5 text-sm tracking-widest border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635]"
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
              onClick={async () => {
                setGoogleBusy(true);
                setErrorMsg('');
                try {
                  const u = await signInWithGooglePopup();
                  setFirebaseUser(u);
                } catch {
                  setErrorMsg('Gagal menghubungkan akun Google Firebase.');
                } finally {
                  setGoogleBusy(false);
                }
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-50 transition-colors"
            >
              <span className="w-4 h-4 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                G
              </span>
              {googleBusy
                ? 'Menghubungkan Google...'
                : 'Hubungkan Google Firebase Admin (Sinkronisasi Cloud)'}
            </button>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting || cooldownSeconds > 0}
              className="px-5 py-2 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {submitting
                ? 'Memeriksa...'
                : needsAdminSetup
                ? 'Simpan & Masuk'
                : 'Masuk'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
