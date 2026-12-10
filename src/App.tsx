import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Printer,
  FileDown,
  Pencil,
  Plus,
  CheckCircle2,
  X,
  ArrowLeft,
  Lock,
  Layers,
  FileText,
  ShieldCheck,
  Bell,
  Users,
  Settings,
  ClipboardCheck,
  FolderKanban,
  History,
  FileSpreadsheet,
  LogOut,
  UserCog,
  Building2,
  KeyRound,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  AuthStatusInfo,
  AuthUser,
  BidangDocSummary,
  BidangPembuatSpd,
  DatabaseBackupMeta,
  DocumentAuditLog,
  DocumentType,
  KopSettings,
  MigrationStatusInfo,
  PegawaiMaster,
  SpdDocument,
  SppdSubTab,
  UserNotificationItem,
  WorkspaceTab,
} from './types/spd';
import {
  clearLegacyBrowserStorage,
  createEmptyDocument,
  DEFAULT_KOP_SETTINGS,
  deduplicatePegawaiDatabase,
  generateId,
  getInitialPegawaiSeed,
} from './utils/storage';
import { getUserIdentity } from './utils/userIdentity';
import { downloadSpdPdf } from './utils/pdfExport';
import { SpdForm } from './components/SpdForm';
import { SppdWorkspace } from './components/SppdWorkspace';
import { SpdList } from './components/SpdList';
import { SpdDocumentPreview } from './components/SpdDocumentPreview';
import { SppdDocumentPreview } from './components/SppdDocumentPreview';
import { RincianDocumentPreview } from './components/RincianDocumentPreview';
import { KuitansiDocumentPreview } from './components/KuitansiDocumentPreview';
import { KopSettingsView } from './components/KopSettingsView';
import { PegawaiDatabaseView } from './components/PegawaiDatabaseView';
import { WelcomeScreen } from './components/WelcomeScreen';
import { AdminAccessModal } from './components/AdminAccessModal';
import { LoginModal, LoginModeTab } from './components/LoginModal';
import { AdminPortal } from './components/AdminPortal';
import {
  changeUserPassword,
  checkAdminSession,
  clearStoredUserSession,
  fetchAuthStatus,
  getStoredAdminName,
  getStoredUserToken,
  logoutAdminSession,
  logoutAllSessions,
} from './utils/adminAuth';
import {
  adminCreateUser,
  adminDeleteDocumentFromServer,
  adminDeleteUser,
  adminExportDocumentsFromServer,
  adminImportDocumentsToServer,
  adminSavePegawaiToServer,
  adminSaveSettingsToServer,
  adminToggleUserStatus,
  adminUpdateDocumentStatus,
  adminUpdateDocumentToServer,
  adminUpdateUser,
  approveInactiveRequest,
  exportUserDocumentsFromServer,
  fetchAdminOverview,
  fetchBootstrap,
  fetchLegacyExportSnapshot,
  fetchUserDocuments,
  markNotificationsRead,
  rejectInactiveRequest,
  requestInactiveStatus,
  saveDocumentToServer,
  saveSppdPejabatToServer,
  seedInitialServerData,
  syncUsersFromFirebaseToServer,
} from './utils/apiClient';
import { exportSpdToExcel } from './utils/excel';
import {
  auth,
  isBootstrapAdminEmail,
  signInWithGooglePopup,
  subscribeFirebaseAuth,
  testConnection,
} from './firebase';
import { formatFirestoreUiError } from './utils/firestoreErrors';
import {
  adminApproveOrRejectInactiveInFirestore,
  adminDeleteSpdInFirestore,
  adminImportSpdInFirestore,
  adminToggleDocStatusInFirestore,
  buildBidangSummaryClient,
  createFirestoreBackupSnapshot,
  getMigrationStatusInFirestore,
  markNotificationsReadInFirestore,
  migrateLegacySnapshotToFirestore,
  normalizeBidangClient,
  replacePegawaiMasterInFirestore,
  requestInactiveInFirestore,
  resolveGoogleAccessForCurrentUser,
  saveKopSettingsInFirestore,
  saveSpdDocumentInFirestore,
  saveSppdPejabatInFirestore,
  subscribeAdminUsers,
  subscribeAuditLogs,
  subscribeDatabaseBackups,
  subscribeKopSettings,
  subscribeNotifications,
  subscribePegawaiMaster,
  subscribeSpdDocuments,
} from './utils/firestoreDb';

type ProtectedTab =
  | 'admin-requests'
  | 'admin-documents'
  | 'admin-users'
  | 'admin-excel'
  | 'pegawai'
  | 'settings'
  | 'admin-logs'
  | 'admin-password';

function isProtectedTab(tab: WorkspaceTab): tab is ProtectedTab {
  return (
    tab === 'admin-requests' ||
    tab === 'admin-documents' ||
    tab === 'admin-users' ||
    tab === 'admin-excel' ||
    tab === 'pegawai' ||
    tab === 'settings' ||
    tab === 'admin-logs' ||
    tab === 'admin-password'
  );
}

const PROTECTED_TAB_LABEL: Record<ProtectedTab, string> = {
  'admin-requests': 'Konfirmasi Perubahan Status Dokumen',
  'admin-documents': 'Daftar Dokumen Admin',
  'admin-users': 'Manajemen Akun Pengguna Bidang',
  'admin-excel': 'MANAJEMEN DATABASE EXCEL',
  pegawai: 'Database Pegawai',
  settings: 'Pengaturan Kop',
  'admin-logs': 'Riwayat & Audit Log',
  'admin-password': 'Ubah Password Admin',
};

function getTabFromLocation(): WorkspaceTab | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const queryTab = (params.get('tab') || '').trim().toLowerCase();
  const hashTab = window.location.hash.replace(/^#/, '').trim().toLowerCase();
  const raw = queryTab || hashTab;
  if (raw === 'beranda' || raw === 'welcome') return 'welcome';
  if (raw === 'input' || raw === 'data-spd') return 'input';
  if (raw === 'sppd') return 'sppd';
  if (raw === 'list') return 'list';
  if (raw === 'preview') return 'preview';
  if (raw === 'admin-requests' || raw === 'admin') return 'admin-requests';
  if (raw === 'admin-documents') return 'admin-documents';
  if (raw === 'admin-users' || raw === 'users') return 'admin-users';
  if (raw === 'admin-excel' || raw === 'excel') return 'admin-excel';
  if (raw === 'pegawai') return 'pegawai';
  if (raw === 'settings') return 'settings';
  if (raw === 'admin-logs' || raw === 'audit-log') return 'admin-logs';
  if (raw === 'admin-password' || raw === 'ubah-password') return 'admin-password';
  return null;
}

function clearProtectedUrlIfNeeded(): void {
  if (typeof window === 'undefined') return;
  const urlTab = getTabFromLocation();
  if (urlTab && isProtectedTab(urlTab)) {
    window.history.replaceState(null, '', window.location.pathname);
  }
}

export default function App() {
  const [documents, setDocuments] = useState<SpdDocument[]>([]);
  const [settings, setSettings] = useState<KopSettings>(() => ({ ...DEFAULT_KOP_SETTINGS }));
  const [pegawaiDb, setPegawaiDb] = useState<PegawaiMaster[]>([]);
  const [notifications, setNotifications] = useState<UserNotificationItem[]>([]);

  // Autentikasi Pengguna Bidang & Admin
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [authStatus, setAuthStatus] = useState<AuthStatusInfo>({
    hasUsers: true,
    needsAdminSetup: false,
  });

  // Data khusus Admin (seluruh dokumen lintas bidang + akun pengguna + ringkasan bidang + audit log)
  const [adminDocs, setAdminDocs] = useState<SpdDocument[]>([]);
  const [adminUsers, setAdminUsers] = useState<AuthUser[]>([]);
  const [bidangSummary, setBidangSummary] = useState<BidangDocSummary[]>([]);
  const [auditLogs, setAuditLogs] = useState<DocumentAuditLog[]>([]);
  const [pendingRequestsCount, setPendingRequestsCount] = useState(0);
  const [adminName, setAdminName] = useState(() => getStoredAdminName());

  // Cloud Firestore Auth, Migrasi & Backup state
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(
    () => auth.currentUser
  );
  const [firestoreAuthorized, setFirestoreAuthorized] = useState(false);
  const [migrationStatus, setMigrationStatus] = useState<MigrationStatusInfo | null>(
    null
  );
  const [backups, setBackups] = useState<DatabaseBackupMeta[]>([]);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('welcome');
  const [returnTab, setReturnTab] = useState<WorkspaceTab>('list');
  const [sppdSubTab, setSppdSubTab] = useState<SppdSubTab>('lembar-spd');
  const [activeDocType, setActiveDocType] = useState<DocumentType>('spt');
  const [selectedPegawaiIndex, setSelectedPegawaiIndex] = useState<number>(0);

  const [draft, setDraft] = useState<SpdDocument>(() =>
    createEmptyDocument(DEFAULT_KOP_SETTINGS)
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<SpdDocument>(() =>
    createEmptyDocument(DEFAULT_KOP_SETTINGS)
  );

  const [toast, setToast] = useState<string | null>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [pendingProtectedTab, setPendingProtectedTab] = useState<ProtectedTab | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [loginInitialMode, setLoginInitialMode] = useState<LoginModeTab>('user');
  const [pendingPostLoginTab, setPendingPostLoginTab] = useState<WorkspaceTab | null>(null);
  const [pendingCreateAfterLogin, setPendingCreateAfterLogin] = useState(false);

  const [adminEditDocId, setAdminEditDocId] = useState<string | null>(null);
  const adminUnlockedRef = useRef(false);
  const currentUserRef = useRef<AuthUser | null>(null);
  const hasAutoMigratedRef = useRef(false);

  const isFirebaseBootstrapAdmin = Boolean(
    firebaseUser &&
      firebaseUser.emailVerified &&
      isBootstrapAdminEmail(firebaseUser.email)
  );

  const isAdminEditingCurrentDoc = Boolean(
    adminUnlocked && adminEditDocId && adminEditDocId === draft.id
  );

  useEffect(() => {
    adminUnlockedRef.current = adminUnlocked;
  }, [adminUnlocked]);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = useCallback((msg: string) => setToast(msg), []);

  const refreshAuthStatusState = useCallback(async () => {
    const info = await fetchAuthStatus();
    setAuthStatus(info);
  }, []);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const activeDocuments = useMemo(
    () => documents.filter((d) => (d.docStatus || 'Aktif') === 'Aktif'),
    [documents]
  );

  const applyServerDocsToActiveState = useCallback((serverDocs: SpdDocument[]) => {
    const activeOnly = serverDocs.filter((d) => (d.docStatus || 'Aktif') === 'Aktif');
    setDocuments(activeOnly);
    setDraft((prev) => {
      const matched = activeOnly.find((d) => d.id === prev.id);
      if (!matched) return prev;
      return {
        ...prev,
        bidangPembuat: matched.bidangPembuat,
        ownerId: matched.ownerId,
        ownerName: matched.ownerName,
        docStatus: matched.docStatus,
        inactiveAt: matched.inactiveAt,
        statusRequest: matched.statusRequest,
      };
    });
    setPreviewDoc((prev) => {
      const matched = activeOnly.find((d) => d.id === prev.id);
      return matched || prev;
    });
  }, []);

  const handleForcedUserLogout = useCallback(
    (msg?: string) => {
      clearStoredUserSession();
      clearLegacyBrowserStorage();
      setCurrentUser(null);
      currentUserRef.current = null;
      setDocuments([]);
      setNotifications([]);
      if (msg) notify(msg);
    },
    [notify]
  );

  const refreshUserDocuments = useCallback(async () => {
    if (!currentUserRef.current && !adminUnlockedRef.current) return;
    if (getStoredUserToken() === 'firebase-google-session') return;
    try {
      const data = await fetchUserDocuments();
      if (!firestoreAuthorized) {
        applyServerDocsToActiveState(data.documents);
        setNotifications(data.notifications);
      }
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if ((status === 401 || status === 403) && !adminUnlockedRef.current) {
        handleForcedUserLogout(
          'Sesi pengguna telah berakhir atau akun dinonaktifkan. Silakan login kembali.'
        );
      }
    }
  }, [applyServerDocsToActiveState, firestoreAuthorized, handleForcedUserLogout]);

  const refreshAdminOverview = useCallback(async (): Promise<boolean> => {
    if (!adminUnlockedRef.current) return false;
    try {
      const overview = await fetchAdminOverview();
      setAdminDocs(overview.documents);
      setAdminUsers(overview.users || []);
      setBidangSummary(overview.bidangSummary || []);
      setPendingRequestsCount(overview.pendingRequestsCount);
      setAuditLogs(overview.auditLogs);
      setSettings(overview.settings);
      setPegawaiDb(overview.pegawaiDb);
      setAdminName(overview.adminName || getStoredAdminName());
      return true;
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        setAdminUnlocked(false);
        adminUnlockedRef.current = false;
        clearProtectedUrlIfNeeded();
        setActiveTab((prev) => (isProtectedTab(prev) ? 'list' : prev));
        return false;
      }
      return false;
    }
  }, []);

  const loadAuthenticatedWorkspace = useCallback(
    async (options?: { skipDraftReplace?: boolean }) => {
      if (!currentUserRef.current && !adminUnlockedRef.current) return;
      if (getStoredUserToken() === 'firebase-google-session') return;
      try {
        const boot = await fetchBootstrap();
        let activeDocs = boot.documents;
        let activePegawai = boot.pegawaiOptions;

        if (adminUnlockedRef.current && boot.needsPegawaiSeed) {
          const seeded = await seedInitialServerData(getInitialPegawaiSeed());
          activeDocs = seeded.documents;
          activePegawai = seeded.pegawaiOptions;
        }

        if (!firestoreAuthorized) {
          applyServerDocsToActiveState(activeDocs);
          setSettings(boot.settings);
          if (activePegawai.length > 0) {
            setPegawaiDb(activePegawai);
          }
          setNotifications(boot.notifications);
        }

        if (!options?.skipDraftReplace && activeDocs[0]) {
          setDraft((prev) => (prev.id === activeDocs[0].id ? prev : { ...activeDocs[0] }));
          setEditingId((prev) => prev || activeDocs[0].id);
          setPreviewDoc((prev) => (prev.id === activeDocs[0].id ? prev : activeDocs[0]));
        }
      } catch (err) {
        const status = (err as { status?: number })?.status;
        if ((status === 401 || status === 403) && !adminUnlockedRef.current) {
          handleForcedUserLogout(
            'Sesi login tidak valid. Silakan masuk kembali dengan akun bidang Anda.'
          );
        }
      }
    },
    [applyServerDocsToActiveState, firestoreAuthorized, handleForcedUserLogout]
  );

  const runLegacyMigrationNow = useCallback(
    async (forceCheck = false) => {
      if (
        !adminUnlockedRef.current ||
        !auth.currentUser ||
        !auth.currentUser.emailVerified ||
        !isBootstrapAdminEmail(auth.currentUser.email)
      ) {
        return;
      }
      try {
        const existingStatus = await getMigrationStatusInFirestore();
        if (existingStatus) {
          setMigrationStatus(existingStatus);
        }
        if (!forceCheck && existingStatus?.migratedAt) {
          await syncUsersFromFirebaseToServer();
          return;
        }

        const legacySnapshot = await fetchLegacyExportSnapshot();
        const result = await migrateLegacySnapshotToFirestore(
          legacySnapshot,
          getStoredAdminName(),
          { forceCheck }
        );
        await syncUsersFromFirebaseToServer();
        const updatedStatus = await getMigrationStatusInFirestore();
        setMigrationStatus(updatedStatus);

        if (forceCheck) {
          notify(
            result.migratedCount > 0
              ? `Sinkronisasi berhasil: ${result.migratedCount} data lama dipindahkan ke Cloud Firestore tanpa duplikasi.`
              : 'Seluruh data lama sudah tersinkron dengan Cloud Firestore.'
          );
        } else if (result.migratedCount > 0) {
          notify(
            `Migrasi otomatis selesai: ${result.migratedCount} rekaman dipindahkan ke Cloud Firestore.`
          );
        }
      } catch (err) {
        if (forceCheck) {
          notify(formatFirestoreUiError(err));
        } else {
          console.error('Auto migration error:', err);
        }
      }
    },
    [notify]
  );

  const handleConnectFirebaseAdmin = useCallback(async () => {
    try {
      const fbUser = await signInWithGooglePopup();
      setFirebaseUser(fbUser);
      await testConnection();
      if (isBootstrapAdminEmail(fbUser.email)) {
        notify(`Google Firebase Admin terhubung (${fbUser.email}). Sinkronisasi Cloud aktif.`);
      } else {
        notify(
          `Akun Google (${fbUser.email || '-'}) terhubung. Gunakan email Admin resmi (${'chalishardhipermata@gmail.com'}) untuk akses penuh Cloud Firestore.`
        );
      }
    } catch {
      notify('Gagal menghubungkan akun Google Firebase.');
    }
  }, [notify]);

  const handleCreateCloudBackup = useCallback(async () => {
    if (!auth.currentUser || !isFirebaseBootstrapAdmin) {
      notify('Hubungkan akun Google Firebase Admin terlebih dahulu untuk membuat backup cloud.');
      return;
    }
    try {
      const { meta, payloadJson } = await createFirestoreBackupSnapshot(
        getStoredAdminName(),
        'Backup manual Admin dari Cloud Firestore'
      );
      const blob = new Blob([payloadJson], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Backup_Firestore_SPD_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify(
        `Backup Cloud Firestore berhasil dibuat (${meta.totalDocuments} dokumen SPD, ${meta.totalUsers} akun) & diunduh.`
      );
    } catch (err) {
      notify(formatFirestoreUiError(err));
    }
  }, [isFirebaseBootstrapAdmin, notify]);

  // Inisialisasi status autentikasi & URL guard saat pertama kali dibuka
  useEffect(() => {
    let active = true;

    const initAuth = async () => {
      clearLegacyBrowserStorage();
      const status = await fetchAuthStatus();
      if (!active) return;
      setAuthStatus(status);

      const urlTab = getTabFromLocation();
      if (urlTab && isProtectedTab(urlTab)) {
        clearProtectedUrlIfNeeded();
        setPendingPostLoginTab(urlTab);
        setLoginInitialMode('admin');
        setActiveTab(urlTab);
      } else if (urlTab && urlTab !== 'welcome') {
        setPendingPostLoginTab(urlTab);
        setLoginInitialMode('user');
        setActiveTab(urlTab);
      }
    };

    void initAuth();

    const handleLocationGuard = () => {
      const urlTab = getTabFromLocation();
      if (!urlTab) return;
      if (isProtectedTab(urlTab) && !adminUnlockedRef.current) {
        clearProtectedUrlIfNeeded();
        setPendingProtectedTab(urlTab);
        if (currentUserRef.current) {
          setAdminModalOpen(true);
        } else {
          setPendingPostLoginTab(urlTab);
          setLoginInitialMode('admin');
          setActiveTab(urlTab);
        }
        return;
      }
      if (urlTab !== 'welcome' && !currentUserRef.current && !adminUnlockedRef.current) {
        setPendingPostLoginTab(urlTab);
        setLoginInitialMode('user');
      }
      setActiveTab(urlTab);
    };

    window.addEventListener('hashchange', handleLocationGuard);
    window.addEventListener('popstate', handleLocationGuard);

    return () => {
      active = false;
      window.removeEventListener('hashchange', handleLocationGuard);
      window.removeEventListener('popstate', handleLocationGuard);
    };
  }, []);

  // Pantau status Firebase Auth & uji koneksi Firestore saat berubah
  useEffect(() => {
    return subscribeFirebaseAuth((fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        void testConnection();
      } else {
        setFirestoreAuthorized(false);
        hasAutoMigratedRef.current = false;
      }
    });
  }, []);

  // Tentukan otorisasi akses Cloud Firestore untuk pengguna/admin aktif
  useEffect(() => {
    let cancelled = false;
    const checkScope = async () => {
      if (!firebaseUser || !firebaseUser.emailVerified || (!currentUser && !adminUnlocked)) {
        if (!cancelled) setFirestoreAuthorized(false);
        return;
      }
      if (isBootstrapAdminEmail(firebaseUser.email)) {
        if (!cancelled) setFirestoreAuthorized(true);
        return;
      }
      try {
        const mapped = await resolveGoogleAccessForCurrentUser();
        if (!cancelled) {
          setFirestoreAuthorized(Boolean(mapped));
        }
      } catch {
        if (!cancelled) setFirestoreAuthorized(false);
      }
    };
    void checkScope();
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, currentUser, adminUnlocked]);

  // Real-time Cloud Firestore Listeners (onSnapshot)
  useEffect(() => {
    if (!firestoreAuthorized || (!currentUser && !adminUnlocked)) return;

    const unsubscribers: Array<() => void> = [];

    if (adminUnlocked && isFirebaseBootstrapAdmin) {
      unsubscribers.push(
        subscribeSpdDocuments({ role: 'ADMIN' }, (docs) => {
          setAdminDocs(docs);
          setBidangSummary(buildBidangSummaryClient(docs));
          setPendingRequestsCount(
            docs.filter((d) => d.statusRequest?.state === 'Menunggu Persetujuan Admin')
              .length
          );
          applyServerDocsToActiveState(docs);
        }),
        subscribeNotifications({ role: 'ADMIN' }, setNotifications),
        subscribeAdminUsers(setAdminUsers),
        subscribeAuditLogs(setAuditLogs),
        subscribeDatabaseBackups(setBackups),
        subscribeKopSettings(setSettings),
        subscribePegawaiMaster((list) => {
          if (list.length > 0) setPegawaiDb(list);
        })
      );

      if (!hasAutoMigratedRef.current) {
        hasAutoMigratedRef.current = true;
        void runLegacyMigrationNow(false);
      }
    } else if (currentUser) {
      unsubscribers.push(
        subscribeSpdDocuments(
          { role: 'USER', bidang: currentUser.bidang },
          (docs) => {
            applyServerDocsToActiveState(docs);
          }
        ),
        subscribeNotifications(
          { role: 'USER', bidang: currentUser.bidang },
          setNotifications
        ),
        subscribeKopSettings(setSettings),
        subscribePegawaiMaster((list) => {
          if (list.length > 0) setPegawaiDb(list);
        })
      );
    }

    return () => {
      for (const unsub of unsubscribers) {
        unsub();
      }
    };
  }, [
    firestoreAuthorized,
    adminUnlocked,
    isFirebaseBootstrapAdmin,
    currentUser,
    applyServerDocsToActiveState,
    runLegacyMigrationNow,
  ]);

  // Sinkronisasi cadangan via Server API / SSE (ketika belum terhubung Google Firebase atau untuk info admin SQLite)
  useEffect(() => {
    if (!currentUser && !adminUnlocked) return;

    const syncNow = () => {
      if ((currentUserRef.current || adminUnlockedRef.current) && !firestoreAuthorized) {
        void refreshUserDocuments();
      }
      if (adminUnlockedRef.current && !firestoreAuthorized) {
        void refreshAdminOverview();
      }
    };

    let eventSource: EventSource | null = null;
    if (typeof EventSource !== 'undefined' && !firestoreAuthorized) {
      eventSource = new EventSource('/api/events');
      eventSource.addEventListener('db-updated', syncNow);
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncNow();
      }
    };

    window.addEventListener('focus', syncNow);
    document.addEventListener('visibilitychange', handleVisibility);
    const interval = window.setInterval(syncNow, 20000);

    return () => {
      eventSource?.close();
      window.removeEventListener('focus', syncNow);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(interval);
    };
  }, [
    currentUser,
    adminUnlocked,
    firestoreAuthorized,
    refreshAdminOverview,
    refreshUserDocuments,
  ]);

  useEffect(() => {
    if (isProtectedTab(activeTab) && !adminUnlocked && currentUser) {
      clearProtectedUrlIfNeeded();
      setPendingProtectedTab(activeTab);
      setAdminModalOpen(true);
      setActiveTab('list');
    }
  }, [activeTab, adminUnlocked, currentUser]);

  useEffect(() => {
    if (
      activeTab === 'input' &&
      draft.docStatus === 'Tidak Aktif' &&
      !isAdminEditingCurrentDoc
    ) {
      setPreviewDoc(draft);
      setActiveDocType('semua');
      setActiveTab('preview');
      notify('Dokumen berstatus Tidak Aktif dan tidak dapat diedit (Mode Baca / View Only).');
    }
  }, [activeTab, draft, isAdminEditingCurrentDoc, notify]);

  const handleCreateNew = useCallback(
    (fromTab?: WorkspaceTab) => {
      if (!currentUserRef.current && !adminUnlockedRef.current) {
        setPendingCreateAfterLogin(true);
        setPendingPostLoginTab('input');
        setLoginInitialMode('user');
        setLoginModalOpen(true);
        return;
      }

      setAdminEditDocId(null);
      const activeUser = currentUserRef.current;
      const { userId, userName } = getUserIdentity();
      const fresh: SpdDocument = {
        ...createEmptyDocument(settings),
        bidangPembuat:
          !adminUnlockedRef.current && activeUser ? activeUser.bidang : '',
        ownerId: activeUser ? activeUser.id : userId,
        ownerName: activeUser ? activeUser.fullName : 'Administrator',
        createdByUserId: activeUser?.id,
        createdByUsername: activeUser?.username,
        docStatus: 'Aktif',
        statusRequest: { state: 'none' },
      };
      if (!activeUser && adminUnlockedRef.current) {
        fresh.ownerName = getStoredAdminName();
      } else if (!activeUser) {
        fresh.ownerName = userName;
      }
      setDraft(fresh);
      setPreviewDoc(fresh);
      setEditingId(null);
      setSelectedPegawaiIndex(0);
      setReturnTab(fromTab || (activeTab !== 'input' ? activeTab : 'list'));
      setActiveTab('input');
    },
    [activeTab, settings]
  );

  const handleLockAdmin = useCallback(
    async (customMessage?: string) => {
      await logoutAdminSession();
      setAdminUnlocked(false);
      adminUnlockedRef.current = false;
      setAdminEditDocId(null);
      setAdminDocs([]);
      setAdminUsers([]);
      setBidangSummary([]);
      setAuditLogs([]);
      setPendingRequestsCount(0);
      setPendingProtectedTab(null);
      setAdminModalOpen(false);
      clearProtectedUrlIfNeeded();

      if (currentUserRef.current) {
        void refreshUserDocuments();
        setActiveTab((prev) => (isProtectedTab(prev) ? 'list' : prev));
      } else {
        setDocuments([]);
        setNotifications([]);
        clearLegacyBrowserStorage();
        setActiveTab('welcome');
      }
      notify(customMessage || 'Sesi Administrator telah dikunci kembali.');
    },
    [notify, refreshUserDocuments]
  );

  const handleLogoutAll = useCallback(async () => {
    await logoutAllSessions();
    clearLegacyBrowserStorage();
    setCurrentUser(null);
    currentUserRef.current = null;
    setAdminUnlocked(false);
    adminUnlockedRef.current = false;
    setAdminEditDocId(null);
    setDocuments([]);
    setNotifications([]);
    setAdminDocs([]);
    setAdminUsers([]);
    setBidangSummary([]);
    setAuditLogs([]);
    setPendingRequestsCount(0);
    setPendingProtectedTab(null);
    setPendingPostLoginTab(null);
    setPendingCreateAfterLogin(false);
    setAdminModalOpen(false);
    setLoginModalOpen(false);
    clearProtectedUrlIfNeeded();
    const empty = createEmptyDocument(settings);
    setDraft(empty);
    setPreviewDoc(empty);
    setEditingId(null);
    setActiveTab('welcome');
    notify('Anda telah keluar dari sesi sistem.');
  }, [notify, settings]);

  const requestTabNavigation = useCallback(
    async (targetTab: WorkspaceTab) => {
      if (targetTab === 'welcome') {
        setAdminEditDocId(null);
        setActiveTab('welcome');
        return;
      }

      if (!currentUserRef.current && !adminUnlockedRef.current) {
        setPendingCreateAfterLogin(targetTab === 'input');
        setPendingPostLoginTab(targetTab);
        setLoginInitialMode(isProtectedTab(targetTab) ? 'admin' : 'user');
        setLoginModalOpen(true);
        return;
      }

      if (
        targetTab === 'input' &&
        draft.docStatus === 'Tidak Aktif' &&
        !isAdminEditingCurrentDoc
      ) {
        setPreviewDoc(draft);
        setActiveDocType('semua');
        setActiveTab('preview');
        notify('Dokumen berstatus Tidak Aktif dan tidak dapat diedit. Dokumen dibuka dalam mode baca (View Only).');
        return;
      }

      if (targetTab === 'preview' && activeTab === 'input') {
        setPreviewDoc(draft);
      }

      if (targetTab === 'list' || isProtectedTab(targetTab)) {
        setAdminEditDocId(null);
      }

      if (isProtectedTab(targetTab)) {
        if (!adminUnlockedRef.current) {
          setPendingProtectedTab(targetTab);
          setAdminModalOpen(true);
          return;
        }

        const session = await checkAdminSession();
        if (!session.authenticated) {
          setAdminUnlocked(false);
          adminUnlockedRef.current = false;
          setAdminEditDocId(null);
          setPendingProtectedTab(targetTab);
          setAdminModalOpen(true);
          setActiveTab((prev) => (isProtectedTab(prev) ? 'list' : prev));
          notify('Sesi administrator telah berakhir. Silakan masuk kembali.');
          return;
        }
        void refreshAdminOverview();
      }

      if (targetTab === 'list') {
        void refreshUserDocuments();
      }

      setActiveTab(targetTab);
    },
    [activeTab, draft, isAdminEditingCurrentDoc, notify, refreshAdminOverview, refreshUserDocuments]
  );

  const handleUserLoginSuccess = useCallback(
    async (user: AuthUser) => {
      setCurrentUser(user);
      currentUserRef.current = user;
      setLoginModalOpen(false);
      await refreshAuthStatusState();

      const createNewAfter = pendingCreateAfterLogin;
      const targetTab = pendingPostLoginTab || 'list';
      setPendingCreateAfterLogin(false);
      setPendingPostLoginTab(null);

      await loadAuthenticatedWorkspace({ skipDraftReplace: createNewAfter });

      if (createNewAfter || targetTab === 'input') {
        const fresh: SpdDocument = {
          ...createEmptyDocument(settings),
          bidangPembuat: user.bidang,
          ownerId: user.id,
          ownerName: user.fullName,
          createdByUserId: user.id,
          createdByUsername: user.username,
          docStatus: 'Aktif',
          statusRequest: { state: 'none' },
        };
        setDraft(fresh);
        setPreviewDoc(fresh);
        setEditingId(null);
        setSelectedPegawaiIndex(0);
        setReturnTab('list');
        setActiveTab('input');
      } else if (isProtectedTab(targetTab)) {
        setPendingProtectedTab(targetTab);
        setAdminModalOpen(true);
      } else {
        setActiveTab(targetTab === 'welcome' ? 'list' : targetTab);
      }

      notify(`Selamat datang, ${user.fullName} (${user.bidang}).`);
    },
    [
      loadAuthenticatedWorkspace,
      notify,
      pendingCreateAfterLogin,
      pendingPostLoginTab,
      refreshAuthStatusState,
      settings,
    ]
  );

  const handleAdminVerified = useCallback(async () => {
    setAdminUnlocked(true);
    adminUnlockedRef.current = true;
    setAdminName(getStoredAdminName());
    setAdminModalOpen(false);
    setLoginModalOpen(false);
    await refreshAuthStatusState();

    const targetFromModal = pendingProtectedTab;
    const targetFromLogin = pendingPostLoginTab;
    const createNewAfter = pendingCreateAfterLogin;
    setPendingProtectedTab(null);
    setPendingPostLoginTab(null);
    setPendingCreateAfterLogin(false);

    await Promise.all([
      loadAuthenticatedWorkspace({ skipDraftReplace: createNewAfter }),
      refreshAdminOverview(),
    ]);

    if (createNewAfter) {
      const fresh: SpdDocument = {
        ...createEmptyDocument(settings),
        ownerName: getStoredAdminName(),
        docStatus: 'Aktif',
        statusRequest: { state: 'none' },
      };
      setDraft(fresh);
      setPreviewDoc(fresh);
      setEditingId(null);
      setSelectedPegawaiIndex(0);
      setReturnTab('admin-documents');
      setActiveTab('input');
    } else {
      const target =
        targetFromModal ||
        (targetFromLogin && targetFromLogin !== 'welcome'
          ? targetFromLogin
          : 'admin-requests');
      setActiveTab(target);
    }

    notify('Akses Administrator berhasil dibuka.');
  }, [
    loadAuthenticatedWorkspace,
    notify,
    pendingCreateAfterLogin,
    pendingPostLoginTab,
    pendingProtectedTab,
    refreshAdminOverview,
    refreshAuthStatusState,
    settings,
  ]);

  const handleSaveDocument = async (
    doc: SpdDocument,
    targetAfter: 'stay' | 'preview' | 'sppd' = 'stay'
  ) => {
    const asAdmin = Boolean(
      adminUnlockedRef.current && adminEditDocId && adminEditDocId === doc.id
    );

    if (doc.docStatus === 'Tidak Aktif' && !asAdmin) {
      notify('Dokumen berstatus Tidak Aktif dan tidak dapat diedit atau disimpan perubahannya.');
      return;
    }

    const now = new Date().toISOString();
    const activeUser = currentUserRef.current;
    const effectiveBidang =
      !adminUnlockedRef.current && activeUser ? activeUser.bidang : doc.bidangPembuat;

    const record: SpdDocument = {
      ...doc,
      bidangPembuat: effectiveBidang,
      ownerId: doc.ownerId || activeUser?.id || 'admin',
      ownerName: doc.ownerName || activeUser?.fullName || getStoredAdminName(),
      createdByUserId: doc.createdByUserId || activeUser?.id,
      createdByUsername: doc.createdByUsername || activeUser?.username,
      updatedAt: now,
      createdAt: doc.createdAt || now,
    };

    try {
      let saved: SpdDocument;
      if (firestoreAuthorized && auth.currentUser) {
        saved = await saveSpdDocumentInFirestore(record, {
          role: asAdmin ? 'ADMIN' : 'USER',
          actorName: asAdmin
            ? getStoredAdminName()
            : activeUser?.fullName || 'Pengguna SPD',
          bidang: effectiveBidang,
        });
        // Sinkronisasi latar belakang ke server Express bila sesi server tersedia
        if (asAdmin) {
          void adminUpdateDocumentToServer(saved).catch(() => {});
        } else if (getStoredUserToken() !== 'firebase-google-session') {
          void saveDocumentToServer(saved).catch(() => {});
        }
      } else {
        saved = asAdmin
          ? await adminUpdateDocumentToServer(record)
          : await saveDocumentToServer(record);
      }

      const exists = documents.some((d) => d.id === saved.id);
      const nextList =
        (saved.docStatus || 'Aktif') === 'Aktif'
          ? exists
            ? documents.map((d) => (d.id === saved.id ? saved : d))
            : [saved, ...documents]
          : documents.filter((d) => d.id !== saved.id);

      setDocuments(nextList);
      if (asAdmin) {
        setAdminDocs((prev) => prev.map((d) => (d.id === saved.id ? saved : d)));
      }
      setEditingId(saved.id);
      setDraft(saved);
      setPreviewDoc(saved);
      if (adminUnlockedRef.current && !firestoreAuthorized) {
        await Promise.all([refreshUserDocuments(), refreshAdminOverview()]);
      }

      if (targetAfter === 'preview') {
        setReturnTab(activeTab === 'sppd' ? 'sppd' : 'input');
        setActiveDocType('semua');
        setActiveTab('preview');
        notify(
          asAdmin
            ? 'Perubahan dokumen disimpan langsung oleh Administrator dan siap dicetak.'
            : 'Dokumen disimpan permanen ke Firebase dan siap dicetak.'
        );
      } else if (targetAfter === 'sppd') {
        setActiveTab('sppd');
        notify('Data SPD disimpan. Silakan lanjutkan pengelolaan pada menu SPPD.');
      } else {
        notify(
          asAdmin
            ? 'Perubahan dokumen berhasil disimpan langsung oleh Administrator dan disinkronkan.'
            : exists
            ? 'Perubahan dokumen SPD berhasil disimpan ke Firebase.'
            : 'Dokumen SPD baru berhasil disimpan ke Firebase.'
        );
      }
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (asAdmin && status === 401) {
        await handleLockAdmin(
          'Sesi administrator telah berakhir. Silakan login Admin kembali untuk menyimpan perubahan.'
        );
        return;
      }
      notify(formatFirestoreUiError(err));
    }
  };

  const handleEditDocument = (doc: SpdDocument) => {
    const canAdminOverride = Boolean(
      adminUnlockedRef.current && adminEditDocId && adminEditDocId === doc.id
    );

    if (doc.docStatus === 'Tidak Aktif' && !canAdminOverride) {
      setPreviewDoc(doc);
      setDraft(doc);
      setEditingId(doc.id);
      setSelectedPegawaiIndex(0);
      setReturnTab(activeTab !== 'input' ? activeTab : 'list');
      setActiveDocType('semua');
      setActiveTab('preview');
      notify('Dokumen berstatus Tidak Aktif dan tidak dapat diedit. Dokumen dibuka dalam mode baca (View Only).');
      return;
    }

    if (!canAdminOverride) {
      setAdminEditDocId(null);
    }

    const copy: SpdDocument = {
      ...doc,
      pegawai: doc.pegawai.map((p) => ({
        ...p,
        biaya: p.biaya ? { ...p.biaya } : undefined,
      })),
      signature: doc.signature ? { ...doc.signature } : { mode: 'none' },
    };
    setDraft(copy);
    setPreviewDoc(copy);
    setEditingId(doc.id);
    setSelectedPegawaiIndex(0);
    setReturnTab(
      canAdminOverride
        ? 'admin-documents'
        : activeTab !== 'input'
        ? activeTab
        : 'list'
    );
    setActiveTab('input');
  };

  const handleAdminEditDocument = async (doc: SpdDocument) => {
    const session = await checkAdminSession();
    if (!session.authenticated) {
      await handleLockAdmin(
        'Sesi administrator telah berakhir. Silakan masukkan kode akses kembali.'
      );
      return;
    }

    const copy: SpdDocument = {
      ...doc,
      pegawai: doc.pegawai.map((p) => ({
        ...p,
        biaya: p.biaya ? { ...p.biaya } : undefined,
      })),
      signature: doc.signature ? { ...doc.signature } : { mode: 'none' },
    };
    setAdminEditDocId(doc.id);
    setDraft(copy);
    setPreviewDoc(copy);
    setEditingId(doc.id);
    setSelectedPegawaiIndex(0);
    setReturnTab('admin-documents');
    setActiveTab('input');
    notify(
      `Membuka dokumen ${doc.nomorSurat || ''} dalam Mode Edit Administrator.`
    );
  };

  const handlePreviewDocument = (doc: SpdDocument) => {
    setAdminEditDocId(null);
    setPreviewDoc(doc);
    setDraft(doc);
    setEditingId(doc.id);
    setSelectedPegawaiIndex(0);
    setReturnTab('list');
    setActiveDocType('semua');
    setActiveTab('preview');
  };

  const handleDuplicateDocument = async (doc: SpdDocument) => {
    const now = new Date().toISOString();
    const activeUser = currentUserRef.current;
    const { userId, userName } = getUserIdentity();
    const copy: SpdDocument = {
      ...doc,
      id: generateId('spd'),
      nomorSurat: doc.nomorSurat ? `${doc.nomorSurat} (Salinan)` : '',
      bidangPembuat:
        !adminUnlockedRef.current && activeUser ? activeUser.bidang : doc.bidangPembuat,
      pegawai: doc.pegawai.map((p) => ({
        ...p,
        id: generateId('peg'),
        biaya: p.biaya ? { ...p.biaya } : undefined,
      })),
      ownerId: activeUser ? activeUser.id : userId,
      ownerName: activeUser ? activeUser.fullName : userName,
      createdByUserId: activeUser?.id,
      createdByUsername: activeUser?.username,
      docStatus: 'Aktif',
      inactiveAt: null,
      statusRequest: { state: 'none' },
      createdAt: now,
      updatedAt: now,
    };

    try {
      const saved =
        firestoreAuthorized && auth.currentUser
          ? await saveSpdDocumentInFirestore(copy, {
              role: adminUnlockedRef.current ? 'ADMIN' : 'USER',
              actorName: activeUser?.fullName || getStoredAdminName(),
              bidang: copy.bidangPembuat,
            })
          : await saveDocumentToServer(copy);
      const nextList = [saved, ...documents];
      applyServerDocsToActiveState(nextList);
      setDraft(saved);
      setPreviewDoc(saved);
      setEditingId(saved.id);
      setSelectedPegawaiIndex(0);
      setActiveTab('input');
      notify('Dokumen berhasil diduplikasi dan dibuka di formulir Data SPD.');
    } catch (err) {
      notify(formatFirestoreUiError(err));
    }
  };

  const handleRequestStatusInactive = async (
    docId: string,
    requestedBy: string,
    reason: string
  ) => {
    const activeUser = currentUserRef.current;
    const updated =
      firestoreAuthorized && auth.currentUser
        ? await requestInactiveInFirestore(docId, requestedBy, reason, {
            actorId: activeUser?.id || auth.currentUser.uid,
            role: adminUnlockedRef.current ? 'ADMIN' : 'USER',
            bidang: activeUser?.bidang,
          })
        : await requestInactiveStatus(docId, requestedBy, reason);
    const nextList = documents.map((d) => (d.id === updated.id ? updated : d));
    applyServerDocsToActiveState(nextList);
    if (adminUnlockedRef.current && !firestoreAuthorized) {
      void refreshAdminOverview();
    }
    notify(
      'Pengajuan perubahan status menjadi Tidak Aktif telah dikirim dan menunggu persetujuan Admin.'
    );
  };

  const handleMarkNotificationsRead = async () => {
    const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
    if (unreadIds.length === 0) return;
    if (firestoreAuthorized && auth.currentUser) {
      await markNotificationsReadInFirestore(unreadIds);
    } else {
      await markNotificationsRead(unreadIds);
    }
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const handleUserExportExcel = async () => {
    try {
      let result: { bidang: string; documents: SpdDocument[] };
      if (firestoreAuthorized && auth.currentUser) {
        const bidangName = currentUserRef.current?.bidang || '';
        const scopedDocs = bidangName
          ? activeDocuments.filter(
              (d) => normalizeBidangClient(d.bidangPembuat) === bidangName
            )
          : activeDocuments;
        result = { bidang: bidangName, documents: scopedDocs };
      } else {
        result = await exportUserDocumentsFromServer();
      }
      if (result.documents.length === 0) {
        notify(`Tidak ada dokumen SPD aktif untuk diekspor pada ${result.bidang || 'bidang Anda'}.`);
        return;
      }
      const scopeLabel = result.bidang ? `Bidang ${result.bidang}` : 'Bidang Saya';
      const safeBidangSlug = (result.bidang || 'bidang')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
      const dateStamp = new Date().toISOString().slice(0, 10);
      const fileName = `database_spd_${safeBidangSlug}_${dateStamp}.xlsx`;
      const rowCount = await exportSpdToExcel(result.documents, fileName, scopeLabel);
      notify(
        `Ekspor Excel ${scopeLabel} berhasil (${result.documents.length} dokumen, ${rowCount} baris pegawai).`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal mengekspor data Excel bidang.');
    }
  };

  const handleAdminExportExcel = async (bidang?: string) => {
    try {
      let result: { bidang: string; documents: SpdDocument[] };
      if (firestoreAuthorized && isFirebaseBootstrapAdmin && adminDocs.length > 0) {
        const cleanBidang =
          bidang && bidang !== 'ALL' ? normalizeBidangClient(bidang) || bidang : '';
        const scoped = cleanBidang
          ? adminDocs.filter(
              (d) => normalizeBidangClient(d.bidangPembuat) === cleanBidang
            )
          : adminDocs;
        result = { bidang: cleanBidang || 'Seluruh Bidang', documents: scoped };
      } else {
        result = await adminExportDocumentsFromServer(bidang);
      }
      if (result.documents.length === 0) {
        notify(`Tidak ada data SPD untuk diekspor pada cakupan "${result.bidang}".`);
        return;
      }
      const scopeLabel =
        result.bidang === 'Seluruh Bidang'
          ? 'Seluruh Bidang'
          : `Bidang ${result.bidang}`;
      const dateStamp = new Date().toISOString().slice(0, 10);
      const slug =
        result.bidang === 'Seluruh Bidang'
          ? 'seluruh_bidang'
          : result.bidang
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '_')
              .replace(/^_+|_+$/g, '');
      const fileName = `database_spd_admin_${slug}_${dateStamp}.xlsx`;
      const rowCount = await exportSpdToExcel(result.documents, fileName, scopeLabel);
      notify(
        `Ekspor Excel Admin (${scopeLabel}) berhasil: ${result.documents.length} dokumen, ${rowCount} baris pegawai.`
      );
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        await handleLockAdmin(
          'Sesi administrator telah berakhir. Silakan login Admin kembali.'
        );
        return;
      }
      notify(err instanceof Error ? err.message : 'Gagal mengekspor database Excel.');
    }
  };

  const handleAdminImportDocuments = async (
    imported: SpdDocument[],
    defaultBidang?: string
  ) => {
    try {
      const result =
        firestoreAuthorized && isFirebaseBootstrapAdmin
          ? await adminImportSpdInFirestore(
              imported,
              defaultBidang,
              getStoredAdminName()
            )
          : await adminImportDocumentsToServer(imported, defaultBidang);
      if (!firestoreAuthorized) {
        await Promise.all([refreshUserDocuments(), refreshAdminOverview()]);
      }
      if (result.importedCount === 0 && result.skippedDuplicates > 0) {
        notify(
          `Impor dibatalkan: seluruh ${result.skippedDuplicates} dokumen sudah ada di database (duplikat dicegah).`
        );
      } else if (result.skippedDuplicates > 0) {
        notify(
          `Berhasil mengimpor ${result.importedCount} dokumen SPD ke database (${result.skippedDuplicates} duplikat dilewati).`
        );
      } else {
        notify(`Berhasil mengimpor ${result.importedCount} dokumen SPD ke database.`);
      }
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        await handleLockAdmin(
          'Sesi administrator telah berakhir. Silakan login Admin kembali.'
        );
        return;
      }
      notify(formatFirestoreUiError(err));
    }
  };

  // Pejabat Dokumen dari Menu SPPD dapat diubah langsung dan tersinkron ke server
  const handleSaveSppdSettings = async (nextSettings: KopSettings) => {
    const previous = settings;
    setSettings(nextSettings);
    try {
      const saved =
        firestoreAuthorized && auth.currentUser
          ? await saveSppdPejabatInFirestore(nextSettings)
          : await saveSppdPejabatToServer(nextSettings);
      setSettings(saved);
    } catch (err) {
      setSettings(previous);
      notify(formatFirestoreUiError(err));
    }
  };

  // Pengaturan Kop lengkap khusus Administrator
  const handleAdminSaveSettings = async (nextSettings: KopSettings) => {
    const previous = settings;
    setSettings(nextSettings);
    try {
      const saved =
        firestoreAuthorized && isFirebaseBootstrapAdmin
          ? await saveKopSettingsInFirestore(nextSettings)
          : await adminSaveSettingsToServer(nextSettings);
      setSettings(saved);
      if (!firestoreAuthorized) void refreshAdminOverview();
    } catch (err) {
      setSettings(previous);
      notify(formatFirestoreUiError(err));
    }
  };

  const handleAdminSavePegawaiDb = async (nextDb: PegawaiMaster[]) => {
    const previous = pegawaiDb;
    const deduplicated = deduplicatePegawaiDatabase(nextDb);
    setPegawaiDb(deduplicated);
    try {
      const serverSaved =
        firestoreAuthorized && isFirebaseBootstrapAdmin
          ? await replacePegawaiMasterInFirestore(deduplicated, true)
          : await adminSavePegawaiToServer(deduplicated);
      setPegawaiDb(serverSaved);
      if (!firestoreAuthorized) void refreshAdminOverview();
    } catch (err) {
      setPegawaiDb(previous);
      notify(formatFirestoreUiError(err));
    }
  };

  const handleAdminResetPegawaiDb = async () => {
    const previous = pegawaiDb;
    const reset = getInitialPegawaiSeed();
    setPegawaiDb(reset);
    try {
      const serverSaved =
        firestoreAuthorized && isFirebaseBootstrapAdmin
          ? await replacePegawaiMasterInFirestore(reset, true)
          : await adminSavePegawaiToServer(reset);
      setPegawaiDb(serverSaved);
      if (!firestoreAuthorized) void refreshAdminOverview();
    } catch (err) {
      setPegawaiDb(previous);
      notify(formatFirestoreUiError(err));
    }
  };

  const handleUpdateDefaultSignature = (dataUrl: string) => {
    const nextSettings: KopSettings = {
      ...settings,
      defaultSignature: {
        mode: 'image',
        imageDataUrl: dataUrl,
        signedBy: settings.namaPejabat,
        signedAt: new Date().toISOString(),
      },
    };
    void handleSaveSppdSettings(nextSettings);
  };

  // Handler kontrol Admin pada Portal Admin
  const handleApproveRequest = async (docId: string, note: string) => {
    const updated =
      firestoreAuthorized && isFirebaseBootstrapAdmin
        ? await adminApproveOrRejectInactiveInFirestore(
            docId,
            'approve',
            getStoredAdminName(),
            note
          )
        : await approveInactiveRequest(docId, note);
    if (!firestoreAuthorized) {
      await Promise.all([refreshUserDocuments(), refreshAdminOverview()]);
    }
    notify(
      `Pengajuan dokumen ${updated.nomorSurat || ''} disetujui. Status dokumen kini Tidak Aktif.`
    );
  };

  const handleRejectRequest = async (docId: string, reason: string) => {
    const updated =
      firestoreAuthorized && isFirebaseBootstrapAdmin
        ? await adminApproveOrRejectInactiveInFirestore(
            docId,
            'reject',
            getStoredAdminName(),
            reason
          )
        : await rejectInactiveRequest(docId, reason);
    if (!firestoreAuthorized) {
      await Promise.all([refreshUserDocuments(), refreshAdminOverview()]);
    }
    notify(
      `Pengajuan penonaktifan ${updated.nomorSurat || ''} ditolak. Dokumen tetap berstatus Aktif.`
    );
  };

  const handleReactivateDocument = async (docId: string, note = '') => {
    const updated =
      firestoreAuthorized && isFirebaseBootstrapAdmin
        ? await adminToggleDocStatusInFirestore(
            docId,
            'Aktif',
            getStoredAdminName(),
            note
          )
        : await adminUpdateDocumentStatus(docId, 'Aktif', note);
    if (!firestoreAuthorized) {
      await Promise.all([refreshUserDocuments(), refreshAdminOverview()]);
    }
    notify(
      `Dokumen ${updated.nomorSurat || ''} diaktifkan kembali dan berstatus Aktif.`
    );
  };

  const handleDeactivateDocument = async (docId: string, note = '') => {
    const updated =
      firestoreAuthorized && isFirebaseBootstrapAdmin
        ? await adminToggleDocStatusInFirestore(
            docId,
            'Tidak Aktif',
            getStoredAdminName(),
            note
          )
        : await adminUpdateDocumentStatus(docId, 'Tidak Aktif', note);
    if (!firestoreAuthorized) {
      await Promise.all([refreshUserDocuments(), refreshAdminOverview()]);
    }
    notify(
      `Dokumen ${updated.nomorSurat || ''} diubah menjadi Tidak Aktif.`
    );
  };

  const handleAdminDeleteDocument = async (docId: string) => {
    try {
      if (firestoreAuthorized && isFirebaseBootstrapAdmin) {
        await adminDeleteSpdInFirestore(docId, getStoredAdminName());
        void adminDeleteDocumentFromServer(docId).catch(() => {});
      } else {
        await adminDeleteDocumentFromServer(docId);
      }
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        await handleLockAdmin(
          'Sesi administrator telah berakhir. Silakan login Admin kembali.'
        );
      }
      throw err;
    }

    const remainingUserDocs = documents.filter((d) => d.id !== docId);
    setDocuments(remainingUserDocs);
    setAdminDocs((prev) => prev.filter((d) => d.id !== docId));

    if (adminEditDocId === docId) {
      setAdminEditDocId(null);
    }
    if (draft.id === docId || editingId === docId || previewDoc.id === docId) {
      const fallback = remainingUserDocs[0] || createEmptyDocument(settings);
      setDraft(fallback);
      setPreviewDoc(fallback);
      setEditingId(remainingUserDocs[0]?.id || null);
    }

    if (!firestoreAuthorized) {
      await Promise.all([refreshUserDocuments(), refreshAdminOverview()]);
    }
    notify('Dokumen berhasil dihapus permanen oleh Administrator dari Firebase dan seluruh daftar.');
  };

  // Handler Manajemen Akun Pengguna Bidang (Khusus Admin)
  const handleCreateUser = async (payload: {
    username: string;
    fullName: string;
    bidang: BidangPembuatSpd;
    googleEmail?: string;
    password: string;
    isActive: boolean;
  }) => {
    const updatedUsers = await adminCreateUser(payload);
    setAdminUsers(updatedUsers);
    await refreshAuthStatusState();
    if (!firestoreAuthorized) void refreshAdminOverview();
    notify(`Akun pengguna "${payload.username}" (${payload.bidang}) berhasil dibuat.`);
  };

  const handleUpdateUser = async (
    userId: string,
    payload: {
      username: string;
      fullName: string;
      bidang: BidangPembuatSpd;
      googleEmail?: string;
      password?: string;
      isActive: boolean;
    }
  ) => {
    const updatedUsers = await adminUpdateUser(userId, payload);
    setAdminUsers(updatedUsers);
    if (!firestoreAuthorized) void refreshAdminOverview();
    notify(`Akun pengguna "${payload.username}" berhasil diperbarui.`);
  };

  const handleToggleUserStatus = async (userId: string, isActive: boolean) => {
    const updatedUsers = await adminToggleUserStatus(userId, isActive);
    setAdminUsers(updatedUsers);
    if (!firestoreAuthorized) void refreshAdminOverview();
    notify(
      isActive
        ? 'Akun pengguna berhasil diaktifkan kembali.'
        : 'Akun pengguna berhasil dinonaktifkan dan sesinya diputus.'
    );
  };

  const handleDeleteUser = async (userId: string) => {
    const updatedUsers = await adminDeleteUser(userId);
    setAdminUsers(updatedUsers);
    await refreshAuthStatusState();
    if (!firestoreAuthorized) void refreshAdminOverview();
    notify('Akun pengguna berhasil dihapus.');
  };

  const handlePrint = (docType?: DocumentType) => {
    if (docType) {
      setActiveDocType(docType);
    }
    if (activeTab !== 'preview') {
      setReturnTab(activeTab === 'sppd' ? 'sppd' : 'list');
      setPreviewDoc(draft);
      setActiveTab('preview');
      window.setTimeout(() => window.print(), 140);
      return;
    }
    window.print();
  };

  const handleDownloadPdf = async (targetDoc?: SpdDocument, docTypeOverride?: DocumentType) => {
    const docToExport = targetDoc || draft;
    const typeToExport = docTypeOverride || activeDocType;
    setIsDownloadingPdf(true);
    try {
      await downloadSpdPdf(docToExport, settings, typeToExport, selectedPegawaiIndex);
      notify(`File PDF (${docToExport.nomorSurat}) berhasil diunduh.`);
    } catch {
      notify('Gagal membuat file PDF.');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  // MENU BAR PENGGUNA UTAMA
  const userNavItems: { id: WorkspaceTab; label: string; badgeCount?: number }[] = [
    { id: 'input', label: 'Data SPD' },
    { id: 'sppd', label: 'SPPD & Biaya' },
    {
      id: 'list',
      label: `Daftar Dokumen (${activeDocuments.length})`,
      badgeCount: unreadNotificationsCount,
    },
  ];

  // MENU BAR KHUSUS ADMINISTRATOR
  const adminNavItems: {
    id: ProtectedTab;
    label: string;
    badgeCount?: number;
    icon: typeof ClipboardCheck;
  }[] = [
    {
      id: 'admin-requests',
      label: 'Konfirmasi Status',
      badgeCount: pendingRequestsCount,
      icon: ClipboardCheck,
    },
    {
      id: 'admin-documents',
      label: `Dokumen Admin (${adminDocs.length})`,
      icon: FolderKanban,
    },
    {
      id: 'admin-users',
      label: `Akun Pengguna (${adminUsers.length})`,
      icon: UserCog,
    },
    {
      id: 'admin-excel',
      label: 'Database Excel',
      icon: FileSpreadsheet,
    },
    {
      id: 'pegawai',
      label: `Data Pegawai (${pegawaiDb.length})`,
      icon: Users,
    },
    {
      id: 'settings',
      label: 'Pengaturan Kop',
      icon: Settings,
    },
    {
      id: 'admin-logs',
      label: `Audit Log (${auditLogs.length})`,
      icon: History,
    },
    {
      id: 'admin-password',
      label: 'Ubah Password Admin',
      icon: KeyRound,
    },
  ];

  const docTitleLabel: Record<DocumentType, string> = {
    spt: 'Surat Tugas (SPT)',
    sppd: 'Lembar SPD (SPPD)',
    rincian: 'Rincian Biaya Perjalanan Dinas',
    kuitansi: 'Kuitansi Perjalanan Dinas',
    semua: 'Paket Lengkap Dokumen SPD',
  };

  if (activeTab === 'welcome') {
    return (
      <>
        <WelcomeScreen
          adminUnlocked={adminUnlocked}
          currentUser={currentUser}
          onOpenLogin={() => {
            setPendingCreateAfterLogin(false);
            setPendingPostLoginTab(null);
            setLoginInitialMode('user');
            setLoginModalOpen(true);
          }}
          onGoDashboard={() => {
            if (adminUnlockedRef.current) {
              void requestTabNavigation('admin-requests');
            } else {
              void requestTabNavigation('list');
            }
          }}
          onLogout={() => void handleLogoutAll()}
        />
        <LoginModal
          isOpen={loginModalOpen}
          initialMode={loginInitialMode}
          authStatus={authStatus}
          targetDescription={
            pendingPostLoginTab && isProtectedTab(pendingPostLoginTab)
              ? PROTECTED_TAB_LABEL[pendingPostLoginTab]
              : pendingPostLoginTab === 'input'
              ? 'Formulir Buat SPD Baru'
              : pendingPostLoginTab === 'list'
              ? 'Dashboard & Daftar Dokumen Bidang'
              : undefined
          }
          onUserSuccess={(user) => void handleUserLoginSuccess(user)}
          onAdminSuccess={() => void handleAdminVerified()}
          onRefreshAuthStatus={() => void refreshAuthStatusState()}
          onCancel={() => {
            setLoginModalOpen(false);
            setPendingPostLoginTab(null);
            setPendingCreateAfterLogin(false);
          }}
        />
        <AdminAccessModal
          isOpen={adminModalOpen}
          needsAdminSetup={authStatus.needsAdminSetup}
          targetMenuLabel={
            pendingProtectedTab
              ? PROTECTED_TAB_LABEL[pendingProtectedTab]
              : 'Menu Administrator'
          }
          onSuccess={() => void handleAdminVerified()}
          onCancel={() => {
            setAdminModalOpen(false);
            setPendingProtectedTab(null);
          }}
        />
      </>
    );
  }

  // Gerbang Autentikasi Penuh jika pengguna mengakses tab internal tanpa login
  if (!currentUser && !adminUnlocked) {
    return (
      <LoginModal
        isOpen
        fullPage
        initialMode={loginInitialMode}
        authStatus={authStatus}
        targetDescription={
          pendingPostLoginTab && isProtectedTab(pendingPostLoginTab)
            ? PROTECTED_TAB_LABEL[pendingPostLoginTab]
            : activeTab === 'input'
            ? 'Formulir Data SPD'
            : activeTab === 'sppd'
            ? 'Menu SPPD & Biaya'
            : 'Dashboard & Daftar Dokumen Bidang'
        }
        onUserSuccess={(user) => void handleUserLoginSuccess(user)}
        onAdminSuccess={() => void handleAdminVerified()}
        onRefreshAuthStatus={() => void refreshAuthStatusState()}
        onCancel={() => {
          setPendingPostLoginTab(null);
          setPendingCreateAfterLogin(false);
          setActiveTab('welcome');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8FA] text-slate-900">
      {/* MENU BAR UTAMA PENGGUNA */}
      <header className="no-print sticky top-0 z-30 border-b border-[#083528]/80 shadow-xs">
        <div className="bg-[#0B4635] text-white">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() =>
                void requestTabNavigation(adminUnlocked ? 'admin-requests' : 'list')
              }
              className="text-[15px] font-bold tracking-tight text-white whitespace-nowrap shrink-0 hover:text-emerald-100 transition-colors text-left cursor-pointer"
            >
              Administrasi SPD Komidag
            </button>

            <nav
              aria-label="Navigasi utama"
              className="hidden lg:flex items-center gap-2 text-sm font-medium"
            >
              {userNavItems.map((item) => {
                const isActive =
                  activeTab === item.id ||
                  (activeTab === 'preview' && item.id === 'list' && returnTab === 'list') ||
                  (activeTab === 'preview' && item.id === 'sppd' && returnTab === 'sppd');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void requestTabNavigation(item.id)}
                    className={`px-4 h-14 border-b-2 transition-colors whitespace-nowrap shrink-0 tabular-nums inline-flex items-center gap-2 ${
                      isActive
                        ? 'border-amber-300 text-white font-semibold bg-white/8'
                        : 'border-transparent text-emerald-100/85 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <span>{item.label}</span>
                    {Boolean(item.badgeCount && item.badgeCount > 0) && (
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-bold bg-amber-300 text-slate-950 rounded-md"
                        title="Pemberitahuan status dokumen"
                      >
                        <Bell className="w-3 h-3" />
                        {item.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              {currentUser && !adminUnlocked && (
                <div
                  className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-emerald-50 bg-white/10 border border-white/15 rounded-lg max-w-[260px]"
                  title={`${currentUser.fullName} — ${currentUser.bidang}`}
                >
                  <Building2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span className="truncate">{currentUser.bidang}</span>
                </div>
              )}

              {adminUnlocked && (
                <button
                  type="button"
                  onClick={() => void handleLockAdmin()}
                  title="Kunci kembali sesi Administrator"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-amber-100 bg-white/10 border border-white/20 rounded-lg hover:bg-white/15 transition-colors whitespace-nowrap shrink-0"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Kunci Admin</span>
                  <span className="sm:hidden">Kunci</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleCreateNew()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B4635] bg-white rounded-lg hover:bg-emerald-50 transition-colors whitespace-nowrap shrink-0 shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                Buat SPD Baru
              </button>

              <button
                type="button"
                onClick={() => void handleLogoutAll()}
                title="Keluar dari akun saat ini"
                aria-label="Keluar"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-emerald-100 hover:text-white bg-white/10 hover:bg-white/20 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </div>
          </div>

          {/* Mobile / Tablet Nav Pengguna */}
          <nav
            aria-label="Navigasi seluler"
            className="lg:hidden bg-[#083528] border-t border-white/10 px-4 sm:px-6 py-2 flex items-center gap-2 overflow-x-auto"
          >
            {userNavItems.map((item) => {
              const isActive =
                activeTab === item.id ||
                (activeTab === 'preview' && item.id === 'list' && returnTab === 'list') ||
                (activeTab === 'preview' && item.id === 'sppd' && returnTab === 'sppd');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void requestTabNavigation(item.id)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors ${
                    isActive
                      ? 'bg-white text-[#0B4635] font-semibold shadow-xs'
                      : 'text-emerald-100 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span>{item.label}</span>
                  {Boolean(item.badgeCount && item.badgeCount > 0) && (
                    <span className="px-1.5 py-0.2 text-[10px] font-bold bg-amber-300 text-slate-950 rounded">
                      {item.badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* MENU BAR KHUSUS ADMINISTRATOR */}
        {adminUnlocked && (
          <div className="bg-[#072B21] text-white border-t border-white/10">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2 flex items-center justify-between gap-4 overflow-x-auto">
              <div className="flex items-center gap-2 shrink-0 pr-3 border-r border-white/15">
                <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="text-xs font-semibold text-amber-200 whitespace-nowrap">
                  Portal Admin
                </span>
              </div>

              <nav className="flex items-center gap-1.5 flex-1 overflow-x-auto">
                {adminNavItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void requestTabNavigation(item.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                        isActive
                          ? 'bg-white text-[#072B21] font-semibold shadow-xs'
                          : 'text-emerald-100/90 hover:bg-white/10 hover:text-white font-medium'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{item.label}</span>
                      {Boolean(item.badgeCount && item.badgeCount > 0) && (
                        <span className="px-1.5 py-0.2 text-[11px] font-bold bg-amber-300 text-slate-950 rounded">
                          {item.badgeCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
          </div>
        )}
      </header>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="no-print fixed bottom-5 right-5 z-50 max-w-sm bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl border border-slate-800 flex items-center gap-3 text-xs sm:text-sm"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="flex-1 leading-snug">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-white p-0.5 rounded transition-colors"
            aria-label="Tutup notifikasi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 print:p-0 print:m-0 print:max-w-none">
        {activeTab === 'input' && (
          <div className="no-print">
            <SpdForm
              draft={draft}
              settings={settings}
              isEditing={Boolean(editingId)}
              onChange={(next) => {
                setDraft(next);
                setPreviewDoc(next);
              }}
              onSave={(doc, targetAfter) => void handleSaveDocument(doc, targetAfter)}
              onReset={() => handleCreateNew(returnTab)}
              onUpdateDefaultSignature={handleUpdateDefaultSignature}
              pegawaiDb={pegawaiDb}
              canManagePegawaiDb={adminUnlocked}
              onOpenPegawaiDb={() => void requestTabNavigation('pegawai')}
              onBack={() => {
                const target = returnTab === 'input' ? 'list' : returnTab;
                if (target !== 'sppd' && target !== 'preview') {
                  setAdminEditDocId(null);
                }
                setActiveTab(target);
              }}
              backLabel={
                returnTab === 'welcome'
                  ? 'Kembali ke Menu Utama'
                  : returnTab === 'admin-documents'
                  ? 'Kembali ke Daftar Dokumen Admin'
                  : returnTab === 'sppd'
                  ? 'Kembali ke SPPD'
                  : returnTab === 'preview'
                  ? 'Kembali ke Pratinjau'
                  : 'Kembali ke Daftar Dokumen'
              }
              isAdminEditMode={isAdminEditingCurrentDoc}
              lockedBidang={!adminUnlocked ? currentUser?.bidang || null : null}
            />
          </div>
        )}

        {activeTab === 'sppd' && (
          <div className="no-print">
            <SppdWorkspace
              activeDoc={draft}
              documents={activeDocuments}
              settings={settings}
              pegawaiDb={pegawaiDb}
              activeSubTab={sppdSubTab}
              selectedPegawaiIndex={selectedPegawaiIndex}
              isExportingPdf={isDownloadingPdf}
              canEditInactive={isAdminEditingCurrentDoc}
              onChangeSubTab={setSppdSubTab}
              onChangePegawaiIndex={setSelectedPegawaiIndex}
              onSelectDocument={(doc) => {
                setAdminEditDocId(null);
                setDraft(doc);
                setPreviewDoc(doc);
                setEditingId(doc.id);
                setSelectedPegawaiIndex(0);
              }}
              onUpdateDoc={(next) => {
                setDraft(next);
                setPreviewDoc(next);
              }}
              onSaveDoc={(doc) => void handleSaveDocument(doc, 'stay')}
              onSaveSettings={(next) => void handleSaveSppdSettings(next)}
              onPrintDoc={(docType) => handlePrint(docType)}
              onDownloadPdf={(docType) => void handleDownloadPdf(draft, docType)}
              onOpenDataSpd={() => {
                if (
                  draft.docStatus === 'Tidak Aktif' &&
                  !isAdminEditingCurrentDoc
                ) {
                  notify('Dokumen berstatus Tidak Aktif dan tidak dapat diedit (Mode Baca / View Only).');
                  return;
                }
                setReturnTab(isAdminEditingCurrentDoc ? 'admin-documents' : 'sppd');
                setActiveTab('input');
              }}
              onOpenFullPreview={() => {
                setPreviewDoc(draft);
                setReturnTab('sppd');
                setActiveDocType('semua');
                setActiveTab('preview');
              }}
              onNotify={notify}
            />
          </div>
        )}

        {activeTab === 'list' && (
          <div className="no-print">
            <SpdList
              documents={activeDocuments}
              settings={settings}
              activeDocType="semua"
              currentUser={currentUser}
              isAdmin={adminUnlocked}
              notifications={notifications}
              onMarkNotificationsRead={() => void handleMarkNotificationsRead()}
              onCreateNew={() => handleCreateNew('list')}
              onEdit={handleEditDocument}
              onPreview={handlePreviewDocument}
              onDuplicate={(doc) => void handleDuplicateDocument(doc)}
              onRequestStatusInactive={handleRequestStatusInactive}
              onExportExcel={handleUserExportExcel}
              onChangePassword={changeUserPassword}
              onNotify={notify}
            />
          </div>
        )}

        {activeTab === 'preview' && (
          <div className="space-y-5 print:space-y-0">
            {/* Print Controls Bar */}
            <div className="no-print bg-white border border-slate-200/80 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setActiveTab(
                      returnTab === 'sppd'
                        ? 'sppd'
                        : returnTab === 'input'
                        ? 'input'
                        : 'list'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {returnTab === 'sppd'
                    ? 'Kembali ke SPPD'
                    : returnTab === 'input'
                    ? 'Kembali ke Data SPD'
                    : 'Kembali ke Daftar'}
                </button>
                <div className="text-sm">
                  <span className="font-semibold text-slate-900">
                    {docTitleLabel[activeDocType]}
                  </span>
                  <span className="hidden sm:inline text-slate-500 ml-2 font-mono text-xs tabular-nums">
                    {previewDoc.nomorSurat}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setActiveDocType('spt')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap ${
                      activeDocType === 'spt'
                        ? 'bg-white text-slate-900 font-semibold shadow-xs'
                        : 'text-slate-600 font-medium hover:text-slate-900'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Surat Tugas
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveDocType('semua')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap ${
                      activeDocType === 'semua'
                        ? 'bg-white text-slate-900 font-semibold shadow-xs'
                        : 'text-slate-600 font-medium hover:text-slate-900'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Paket Lengkap
                  </button>
                </div>

                <span className="hidden sm:inline-block h-5 w-px bg-slate-200 mx-0.5" aria-hidden="true" />

                <button
                  type="button"
                  disabled={
                    previewDoc.docStatus === 'Tidak Aktif' &&
                    !(adminUnlocked && adminEditDocId && adminEditDocId === previewDoc.id)
                  }
                  onClick={() => handleEditDocument(previewDoc)}
                  title={
                    previewDoc.docStatus === 'Tidak Aktif' &&
                    !(adminUnlocked && adminEditDocId && adminEditDocId === previewDoc.id)
                      ? 'Dokumen berstatus Tidak Aktif dan tidak dapat diedit'
                      : 'Edit Data SPD'
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  disabled={isDownloadingPdf}
                  onClick={() => void handleDownloadPdf(previewDoc, activeDocType)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap transition-colors"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  {isDownloadingPdf ? 'Membuat PDF...' : 'Unduh PDF'}
                </button>
                <button
                  type="button"
                  onClick={() => handlePrint()}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#0B4635] rounded-lg hover:bg-[#083528] whitespace-nowrap transition-colors"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Cetak Dokumen
                </button>
              </div>
            </div>

            {previewDoc.docStatus === 'Tidak Aktif' && (
              <div className="no-print bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs text-red-900">
                <strong>Status Dokumen: Tidak Aktif — Mode Baca (View Only).</strong> Dokumen ini hanya dapat dilihat/dicetak untuk keperluan pemeriksaan serta arsip dan tidak dapat diedit hingga statusnya diaktifkan kembali oleh Administrator.
              </div>
            )}

            {/* Full A4 Sheet Preview */}
            <div className="bg-slate-200/60 border border-slate-200/80 rounded-xl p-4 sm:p-8 overflow-x-auto flex flex-col items-center gap-6 print:bg-white print:border-0 print:p-0 print:block">
              {activeDocType === 'spt' && (
                <SpdDocumentPreview document={previewDoc} settings={settings} scale={1} />
              )}

              {activeDocType === 'sppd' && (
                <SppdDocumentPreview
                  document={previewDoc}
                  settings={settings}
                  pegawaiIndex={selectedPegawaiIndex}
                  scale={1}
                />
              )}

              {activeDocType === 'rincian' && (
                <RincianDocumentPreview
                  document={previewDoc}
                  settings={settings}
                  pegawaiIndex={selectedPegawaiIndex}
                  scale={1}
                />
              )}

              {activeDocType === 'kuitansi' && (
                <KuitansiDocumentPreview document={previewDoc} settings={settings} scale={1} />
              )}

              {activeDocType === 'semua' && (
                <>
                  <div className="print-page-break">
                    <SpdDocumentPreview document={previewDoc} settings={settings} scale={1} />
                  </div>
                  <div className="print-page-break">
                    <SppdDocumentPreview
                      document={previewDoc}
                      settings={settings}
                      pegawaiIndex={0}
                      scale={1}
                    />
                  </div>
                  {previewDoc.pegawai.map((emp, idx) => (
                    <div key={`rincian-${emp.id || idx}`} className="print-page-break">
                      <RincianDocumentPreview
                        document={previewDoc}
                        settings={settings}
                        pegawaiIndex={idx}
                        scale={1}
                      />
                    </div>
                  ))}
                  <div>
                    <KuitansiDocumentPreview document={previewDoc} settings={settings} scale={1} />
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* PANEL KHUSUS ADMINISTRATOR */}
        {adminUnlocked &&
          (activeTab === 'admin-requests' ||
            activeTab === 'admin-documents' ||
            activeTab === 'admin-users' ||
            activeTab === 'admin-excel' ||
            activeTab === 'admin-logs' ||
            activeTab === 'admin-password') && (
            <div className="no-print">
              <AdminPortal
                activeSection={activeTab}
                adminName={adminName}
                documents={adminDocs}
                users={adminUsers}
                bidangSummary={bidangSummary}
                auditLogs={auditLogs}
                settings={settings}
                firebaseConnected={firestoreAuthorized && isFirebaseBootstrapAdmin}
                firebaseEmail={firebaseUser?.email || null}
                migrationStatus={migrationStatus}
                backups={backups}
                onConnectFirebaseAdmin={handleConnectFirebaseAdmin}
                onRunLegacyMigration={() => runLegacyMigrationNow(true)}
                onCreateCloudBackup={handleCreateCloudBackup}
                onApproveRequest={handleApproveRequest}
                onRejectRequest={handleRejectRequest}
                onReactivateDocument={handleReactivateDocument}
                onDeactivateDocument={handleDeactivateDocument}
                onEditDocument={(doc) => void handleAdminEditDocument(doc)}
                onDeleteDocument={handleAdminDeleteDocument}
                onExportExcel={handleAdminExportExcel}
                onImportExcel={handleAdminImportDocuments}
                onCreateUser={handleCreateUser}
                onUpdateUser={handleUpdateUser}
                onToggleUserStatus={handleToggleUserStatus}
                onDeleteUser={handleDeleteUser}
                onNotify={notify}
                onSessionExpired={() =>
                  void handleLockAdmin(
                    'Sesi administrator telah berakhir. Silakan masukkan password Admin kembali.'
                  )
                }
              />
            </div>
          )}

        {activeTab === 'pegawai' && adminUnlocked && (
          <div className="no-print">
            <PegawaiDatabaseView
              pegawaiDb={pegawaiDb}
              onSaveDb={(next) => void handleAdminSavePegawaiDb(next)}
              onResetDb={() => void handleAdminResetPegawaiDb()}
              onNotify={notify}
            />
          </div>
        )}

        {activeTab === 'settings' && adminUnlocked && (
          <div className="no-print">
            <KopSettingsView
              settings={settings}
              documents={adminDocs.length > 0 ? adminDocs : documents}
              onSaveSettings={(next) => void handleAdminSaveSettings(next)}
              onRestoreBackup={(restored) => {
                void handleAdminImportDocuments(restored);
                if (restored[0]) {
                  setPreviewDoc(restored[0]);
                }
              }}
              onNotify={notify}
              onLockAdmin={() => void handleLockAdmin()}
              onSessionExpired={() =>
                void handleLockAdmin(
                  'Sesi administrator telah berakhir. Silakan masukkan kode akses kembali.'
                )
              }
            />
          </div>
        )}
      </main>

      <AdminAccessModal
        isOpen={adminModalOpen}
        needsAdminSetup={authStatus.needsAdminSetup}
        targetMenuLabel={
          pendingProtectedTab
            ? PROTECTED_TAB_LABEL[pendingProtectedTab]
            : 'Menu Administrator'
        }
        onSuccess={() => void handleAdminVerified()}
        onCancel={() => {
          setAdminModalOpen(false);
          setPendingProtectedTab(null);
        }}
      />
    </div>
  );
}
