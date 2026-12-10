import {
  AuthUser,
  BidangDocSummary,
  BidangPembuatSpd,
  DocumentAuditLog,
  DocumentLifecycleStatus,
  KopSettings,
  PegawaiMaster,
  SpdDocument,
  UserNotificationItem,
} from '../types/spd';
import { adminAuthHeadersAsync, getAuthHeadersAsync } from './adminAuth';
import type { LegacySnapshotPayload } from './firestoreDb';

export interface BootstrapResponse {
  documents: SpdDocument[];
  settings: KopSettings;
  pegawaiOptions: PegawaiMaster[];
  needsPegawaiSeed: boolean;
  notifications: UserNotificationItem[];
}

export interface AdminOverviewResponse {
  ok: boolean;
  adminName: string;
  documents: SpdDocument[];
  bidangSummary: BidangDocSummary[];
  users: AuthUser[];
  pendingRequestsCount: number;
  auditLogs: DocumentAuditLog[];
  settings: KopSettings;
  pegawaiDb: PegawaiMaster[];
}

function buildApiError(message: string, status: number): Error & { status?: number } {
  const err = new Error(message) as Error & { status?: number };
  err.status = status;
  return err;
}

export async function fetchBootstrap(): Promise<BootstrapResponse> {
  const res = await fetch('/api/bootstrap', {
    headers: {
      ...(await getAuthHeadersAsync()),
    },
  });
  const data = (await res.json()) as BootstrapResponse & { message?: string };
  if (!res.ok) {
    throw buildApiError(
      data.message || 'Gagal memuat data aplikasi dari server.',
      res.status
    );
  }
  return data;
}

export async function seedInitialServerData(
  pegawaiDb: PegawaiMaster[]
): Promise<{ documents: SpdDocument[]; pegawaiOptions: PegawaiMaster[] }> {
  const res = await fetch('/api/bootstrap/seed', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(await adminAuthHeadersAsync()),
    },
    body: JSON.stringify({ pegawaiDb }),
  });
  const data = (await res.json()) as {
    documents?: SpdDocument[];
    pegawaiOptions?: PegawaiMaster[];
    message?: string;
  };
  if (!res.ok || !data.documents || !data.pegawaiOptions) {
    throw buildApiError(
      data.message || 'Gagal menyinkronkan data awal ke server.',
      res.status
    );
  }
  return {
    documents: data.documents,
    pegawaiOptions: data.pegawaiOptions,
  };
}

export async function fetchUserDocuments(bidangFilter?: string): Promise<{
  documents: SpdDocument[];
  notifications: UserNotificationItem[];
}> {
  const params = bidangFilter ? `?bidang=${encodeURIComponent(bidangFilter)}` : '';
  const res = await fetch(`/api/documents${params}`, {
    headers: {
      ...(await getAuthHeadersAsync()),
    },
  });
  const data = (await res.json()) as {
    documents?: SpdDocument[];
    notifications?: UserNotificationItem[];
    message?: string;
  };
  if (!res.ok || !data.documents) {
    throw buildApiError(data.message || 'Gagal memuat daftar dokumen.', res.status);
  }
  return {
    documents: data.documents,
    notifications: data.notifications || [],
  };
}

export async function exportUserDocumentsFromServer(): Promise<{
  bidang: string;
  documents: SpdDocument[];
}> {
  const res = await fetch('/api/documents/export', {
    headers: {
      ...(await getAuthHeadersAsync()),
    },
  });
  const data = (await res.json()) as {
    ok?: boolean;
    bidang?: string;
    documents?: SpdDocument[];
    message?: string;
  };
  if (!res.ok || !data.documents) {
    throw buildApiError(
      data.message || 'Gagal mengekspor database Excel bidang Anda.',
      res.status
    );
  }
  return {
    bidang: data.bidang || '',
    documents: data.documents,
  };
}

export async function saveDocumentToServer(doc: SpdDocument): Promise<SpdDocument> {
  const res = await fetch('/api/documents', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(await getAuthHeadersAsync()),
    },
    body: JSON.stringify({ document: doc }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    document?: SpdDocument;
    message?: string;
  };
  if (!res.ok || !data.document) {
    throw buildApiError(data.message || 'Gagal menyimpan dokumen ke server.', res.status);
  }
  return data.document;
}

export async function adminExportDocumentsFromServer(
  bidang?: string
): Promise<{ bidang: string; documents: SpdDocument[] }> {
  const qs = bidang && bidang !== 'ALL' ? `?bidang=${encodeURIComponent(bidang)}` : '';
  const res = await fetch(`/api/admin/documents/export${qs}`, {
    headers: {
      ...(await adminAuthHeadersAsync()),
    },
  });
  const data = (await res.json()) as {
    ok?: boolean;
    bidang?: string;
    documents?: SpdDocument[];
    message?: string;
  };
  if (!res.ok || !data.documents) {
    throw buildApiError(
      data.message || 'Gagal mengekspor database dokumen sebagai Administrator.',
      res.status
    );
  }
  return {
    bidang: data.bidang || 'Seluruh Bidang',
    documents: data.documents,
  };
}

export async function adminImportDocumentsToServer(
  docs: SpdDocument[],
  defaultBidang?: string
): Promise<{ importedCount: number; skippedDuplicates: number; documents: SpdDocument[] }> {
  const res = await fetch('/api/admin/documents/import', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(await adminAuthHeadersAsync()),
    },
    body: JSON.stringify({ documents: docs, defaultBidang }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    importedCount?: number;
    skippedDuplicates?: number;
    documents?: SpdDocument[];
    message?: string;
  };
  if (!res.ok || !data.documents) {
    throw buildApiError(
      data.message || 'Gagal mengimpor database Excel ke server.',
      res.status
    );
  }
  return {
    importedCount: data.importedCount ?? 0,
    skippedDuplicates: data.skippedDuplicates ?? 0,
    documents: data.documents,
  };
}

export async function requestInactiveStatus(
  docId: string,
  requestedBy: string,
  reason: string
): Promise<SpdDocument> {
  const res = await fetch(`/api/documents/${encodeURIComponent(docId)}/request-inactive`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(await getAuthHeadersAsync()),
    },
    body: JSON.stringify({ requestedBy, reason }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    document?: SpdDocument;
    message?: string;
  };
  if (!res.ok || !data.document) {
    throw buildApiError(
      data.message || 'Gagal mengajukan perubahan status dokumen.',
      res.status
    );
  }
  return data.document;
}

export async function markNotificationsRead(ids?: string[]): Promise<void> {
  await fetch('/api/notifications/read', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(await getAuthHeadersAsync()),
    },
    body: JSON.stringify({ ids }),
  });
}

export async function saveSppdPejabatToServer(
  settings: KopSettings
): Promise<KopSettings> {
  const res = await fetch('/api/sppd/pejabat', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...(await getAuthHeadersAsync()),
    },
    body: JSON.stringify({
      pejabat: {
        ppkJabatan: settings.ppkJabatan,
        namaPpk: settings.namaPpk,
        nipPpk: settings.nipPpk,
        namaKpa: settings.namaKpa,
        nipKpa: settings.nipKpa,
        namaPptk: settings.namaPptk,
        nipPptk: settings.nipPptk,
        namaPejabat: settings.namaPejabat,
        pangkatPejabat: settings.pangkatPejabat,
        nipPejabat: settings.nipPejabat,
      },
    }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    settings?: KopSettings;
    message?: string;
  };
  if (!res.ok || !data.settings) {
    throw buildApiError(
      data.message || 'Gagal memperbarui nama pejabat dokumen.',
      res.status
    );
  }
  return data.settings;
}

// =========================================================================
// API KHUSUS ADMIN
// =========================================================================
export async function fetchAdminOverview(): Promise<AdminOverviewResponse> {
  const res = await fetch('/api/admin/overview', {
    headers: {
      ...(await adminAuthHeadersAsync()),
    },
  });
  const data = (await res.json()) as AdminOverviewResponse & { message?: string };
  if (!res.ok) {
    throw buildApiError(data.message || 'Akses administrator ditolak.', res.status);
  }
  return data;
}

export async function fetchLegacyExportSnapshot(): Promise<LegacySnapshotPayload> {
  const res = await fetch('/api/admin/legacy-export', {
    headers: {
      ...(await adminAuthHeadersAsync()),
    },
  });
  const data = (await res.json()) as {
    ok?: boolean;
    snapshot?: LegacySnapshotPayload;
    message?: string;
  };
  if (!res.ok || !data.snapshot) {
    throw buildApiError(
      data.message || 'Gagal mengekspor data lama untuk migrasi.',
      res.status
    );
  }
  return data.snapshot;
}

export async function syncUsersFromFirebaseToServer(): Promise<AuthUser[]> {
  const res = await fetch('/api/admin/sync-users-from-firebase', {
    method: 'POST',
    headers: {
      ...(await adminAuthHeadersAsync()),
    },
  });
  const data = (await res.json()) as {
    ok?: boolean;
    users?: AuthUser[];
    message?: string;
  };
  if (!res.ok || !data.users) {
    return [];
  }
  return data.users;
}

export async function approveInactiveRequest(
  docId: string,
  note = ''
): Promise<SpdDocument> {
  const res = await fetch(
    `/api/admin/documents/${encodeURIComponent(docId)}/approve-inactive`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(await adminAuthHeadersAsync()),
      },
      body: JSON.stringify({ note }),
    }
  );
  const data = (await res.json()) as {
    ok?: boolean;
    document?: SpdDocument;
    message?: string;
  };
  if (!res.ok || !data.document) {
    throw buildApiError(data.message || 'Gagal menyetujui pengajuan.', res.status);
  }
  return data.document;
}

export async function rejectInactiveRequest(
  docId: string,
  reason: string
): Promise<SpdDocument> {
  const res = await fetch(
    `/api/admin/documents/${encodeURIComponent(docId)}/reject-inactive`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(await adminAuthHeadersAsync()),
      },
      body: JSON.stringify({ reason }),
    }
  );
  const data = (await res.json()) as {
    ok?: boolean;
    document?: SpdDocument;
    message?: string;
  };
  if (!res.ok || !data.document) {
    throw buildApiError(data.message || 'Gagal menolak pengajuan.', res.status);
  }
  return data.document;
}

export async function adminUpdateDocumentStatus(
  docId: string,
  status: DocumentLifecycleStatus,
  note = ''
): Promise<SpdDocument> {
  const res = await fetch(`/api/admin/documents/${encodeURIComponent(docId)}/status`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(await adminAuthHeadersAsync()),
    },
    body: JSON.stringify({ status, note }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    document?: SpdDocument;
    message?: string;
  };
  if (!res.ok || !data.document) {
    throw buildApiError(data.message || 'Gagal mengubah status dokumen.', res.status);
  }
  return data.document;
}

export async function adminUpdateDocumentToServer(
  doc: SpdDocument
): Promise<SpdDocument> {
  const res = await fetch(`/api/admin/documents/${encodeURIComponent(doc.id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...(await adminAuthHeadersAsync()),
    },
    body: JSON.stringify({ document: doc }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    document?: SpdDocument;
    message?: string;
  };
  if (!res.ok || !data.document) {
    throw buildApiError(
      data.message || 'Gagal menyimpan perubahan dokumen sebagai Administrator.',
      res.status
    );
  }
  return data.document;
}

export async function adminDeleteDocumentFromServer(docId: string): Promise<void> {
  const res = await fetch(`/api/admin/documents/${encodeURIComponent(docId)}`, {
    method: 'DELETE',
    headers: {
      ...(await adminAuthHeadersAsync()),
    },
  });
  const data = (await res.json()) as { ok?: boolean; message?: string };
  if (!res.ok) {
    throw buildApiError(
      data.message || 'Gagal menghapus dokumen sebagai Administrator.',
      res.status
    );
  }
}

export async function adminSaveSettingsToServer(
  settings: KopSettings
): Promise<KopSettings> {
  const res = await fetch('/api/admin/settings', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...(await adminAuthHeadersAsync()),
    },
    body: JSON.stringify({ settings }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    settings?: KopSettings;
    message?: string;
  };
  if (!res.ok || !data.settings) {
    throw buildApiError(data.message || 'Gagal menyimpan pengaturan kop.', res.status);
  }
  return data.settings;
}

export async function adminSavePegawaiToServer(
  pegawaiDb: PegawaiMaster[]
): Promise<PegawaiMaster[]> {
  const res = await fetch('/api/admin/pegawai', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...(await adminAuthHeadersAsync()),
    },
    body: JSON.stringify({ pegawaiDb }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    pegawaiDb?: PegawaiMaster[];
    message?: string;
  };
  if (!res.ok || !data.pegawaiDb) {
    throw buildApiError(data.message || 'Gagal menyimpan database pegawai.', res.status);
  }
  return data.pegawaiDb;
}

// Manajemen Akun Pengguna per Bidang (Khusus Admin)
export async function adminCreateUser(payload: {
  username: string;
  fullName: string;
  bidang: BidangPembuatSpd;
  googleEmail?: string;
  password: string;
  isActive: boolean;
}): Promise<AuthUser[]> {
  const res = await fetch('/api/admin/users', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(await adminAuthHeadersAsync()),
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    users?: AuthUser[];
    message?: string;
  };
  if (!res.ok || !data.users) {
    throw buildApiError(data.message || 'Gagal membuat akun pengguna baru.', res.status);
  }
  return data.users;
}

export async function adminUpdateUser(
  userId: string,
  payload: {
    username: string;
    fullName: string;
    bidang: BidangPembuatSpd;
    googleEmail?: string;
    password?: string;
    isActive: boolean;
  }
): Promise<AuthUser[]> {
  const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...(await adminAuthHeadersAsync()),
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    users?: AuthUser[];
    message?: string;
  };
  if (!res.ok || !data.users) {
    throw buildApiError(data.message || 'Gagal memperbarui akun pengguna.', res.status);
  }
  return data.users;
}

export async function adminToggleUserStatus(
  userId: string,
  isActive: boolean
): Promise<AuthUser[]> {
  const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...(await adminAuthHeadersAsync()),
    },
    body: JSON.stringify({ isActive }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    users?: AuthUser[];
    message?: string;
  };
  if (!res.ok || !data.users) {
    throw buildApiError(data.message || 'Gagal mengubah status akun pengguna.', res.status);
  }
  return data.users;
}

export async function adminDeleteUser(userId: string): Promise<AuthUser[]> {
  const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    headers: {
      ...(await adminAuthHeadersAsync()),
    },
  });
  const data = (await res.json()) as {
    ok?: boolean;
    users?: AuthUser[];
    message?: string;
  };
  if (!res.ok || !data.users) {
    throw buildApiError(data.message || 'Gagal menghapus akun pengguna.', res.status);
  }
  return data.users;
}
