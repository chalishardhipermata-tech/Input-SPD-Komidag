import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, UserCheck, X } from 'lucide-react';
import { PegawaiMaster } from '../types/spd';

interface PegawaiSearchSelectProps {
  pegawaiDb: PegawaiMaster[];
  currentNama: string;
  currentNip: string;
  onSelect: (emp: PegawaiMaster) => void;
  placeholder?: string;
  label?: string;
  compact?: boolean;
}

export const PegawaiSearchSelect: React.FC<PegawaiSearchSelectProps> = ({
  pegawaiDb,
  currentNama,
  currentNip,
  onSelect,
  placeholder = 'Cari & pilih pegawai dari database PDF...',
  label,
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const matchedMaster = useMemo(() => {
    const cleanNip = (currentNip || '').replace(/\D/g, '');
    const cleanNama = (currentNama || '').trim().toLowerCase();
    return pegawaiDb.find((item) => {
      if (cleanNip && item.nip.replace(/\D/g, '') === cleanNip) return true;
      if (cleanNama && item.nama.trim().toLowerCase() === cleanNama) return true;
      return false;
    });
  }, [pegawaiDb, currentNama, currentNip]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pegawaiDb;
    return pegawaiDb.filter(
      (item) =>
        item.nama.toLowerCase().includes(q) ||
        item.nip.toLowerCase().includes(q) ||
        item.pangkatGol.toLowerCase().includes(q) ||
        item.jabatan.toLowerCase().includes(q) ||
        (item.unitKerja || '').toLowerCase().includes(q)
    );
  }, [pegawaiDb, query]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => searchInputRef.current?.focus(), 10);
    } else {
      setQuery('');
    }
  }, [open]);

  const handleChoose = (item: PegawaiMaster) => {
    onSelect(item);
    setOpen(false);
    setQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
      );
      return;
    }

    if (e.key === 'Enter' && filtered[highlightIdx]) {
      e.preventDefault();
      handleChoose(filtered[highlightIdx]);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      {label && (
        <label className="block text-xs font-medium text-slate-700 mb-1">
          {label}
        </label>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`w-full flex items-center justify-between gap-2 text-left bg-white border rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-[#0B4635]/20 focus:border-[#0B4635] ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm'
        } ${
          matchedMaster
            ? 'border-emerald-300 bg-emerald-50/40 text-slate-900'
            : 'border-slate-300 text-slate-700 hover:border-slate-400'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <UserCheck
            className={`w-4 h-4 shrink-0 ${
              matchedMaster ? 'text-[#0B4635]' : 'text-slate-400'
            }`}
          />
          {currentNama ? (
            <div className="truncate">
              <span className="font-medium text-slate-900">{currentNama}</span>
              {currentNip && (
                <span className="ml-2 text-xs font-mono text-slate-500 tabular-nums">
                  ({currentNip})
                </span>
              )}
            </div>
          ) : (
            <span className="text-slate-500 truncate">{placeholder}</span>
          )}
        </div>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          className="absolute z-40 mt-1.5 w-full bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
          onKeyDown={handleKeyDown}
        >
          <div className="p-2 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ketik sebagian nama, NIP, pangkat, atau jabatan..."
              className="w-full bg-transparent text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-slate-400 hover:text-slate-700 p-0.5"
                aria-label="Hapus pencarian"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="px-2.5 py-1 text-[11px] text-slate-500 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between tabular-nums">
            <span>
              Menampilkan {filtered.length} dari {pegawaiDb.length} pegawai
            </span>
            <span>Klik atau tekan Enter untuk Auto-Fill</span>
          </div>

          <ul
            role="listbox"
            className="max-h-64 overflow-y-auto divide-y divide-slate-100"
          >
            {filtered.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-slate-500">
                Tidak ditemukan pegawai yang cocok dengan &ldquo;{query}&rdquo;.
              </li>
            ) : (
              filtered.map((item, idx) => {
                const isSelected = matchedMaster?.id === item.id;
                const isHighlighted = idx === highlightIdx;
                return (
                  <li key={item.id} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onClick={() => handleChoose(item)}
                      onMouseEnter={() => setHighlightIdx(idx)}
                      className={`w-full text-left px-3 py-2 flex items-start justify-between gap-2 transition-colors ${
                        isHighlighted
                          ? 'bg-emerald-50'
                          : isSelected
                          ? 'bg-emerald-50/50'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs sm:text-sm font-medium text-slate-900 truncate">
                          {item.nama}
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono tabular-nums text-slate-700">
                            {item.nip || 'Tanpa NIP'}
                          </span>
                          {item.pangkatGol && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span>{item.pangkatGol}</span>
                            </>
                          )}
                          {item.jabatan && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="truncate">{item.jabatan}</span>
                            </>
                          )}
                        </div>
                      </div>
                      {isSelected && (
                        <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                      )}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
};
