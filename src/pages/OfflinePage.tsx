import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  CloudDownload,
  CloudOff,
  Download,
  FileArchive,
  FileDown,
  HardDrive,
  Headphones,
  Info,
  Layers,
  Library,
  Package,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Trash2,
  TrainFront,
  Upload,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Artwork } from '../components/Artwork';
import { EmptyState, Modal, ProgressRing, Spinner, useOnlineStatus } from '../components/ui';
import { getLanguage } from '../data/languages';
import {
  STARTER_PACK_DEFS,
  STARTER_PACK_IDS,
  exportInstalledPack,
  exportLanguagePack,
  formatBytes,
  installPackFile,
  installStarterPack,
  loadPackIndex,
  storageEstimate,
  uninstallPack,
  type PackIndexItem,
} from '../lib/offline';
import { localized, useUiCopy } from '../lib/ui';
import { useAppStore } from '../store';
import type { ArtworkId, InstalledPack, LanguageCode, UiLocale } from '../types';
import './offline.css';

const PACK_FORMAT_DOCS_URL = 'https://github.com/mpypentakill-cloud/lingoloom/blob/main/docs/PACK_FORMAT.md';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type PackTone = 'en' | 'es' | 'zh' | 'other';

type PackPhase =
  | { status: 'installing'; progress: number }
  | { status: 'error'; message: string };

function toneFor(language: string): PackTone {
  return language === 'en' || language === 'es' || language === 'zh' ? language : 'other';
}

function artFor(language: string): ArtworkId {
  switch (language) {
    case 'en':
      return 'train';
    case 'es':
      return 'market';
    case 'zh':
      return 'tea';
    default:
      return 'books';
  }
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** `formatBytes` tops out at MB, so extend it with GB for storage quotas. */
function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 ** 3) {
    const gb = bytes / 1024 ** 3;
    return `${gb.toFixed(gb >= 10 ? 0 : 1)} GB`;
  }
  return formatBytes(bytes);
}

function formatInstalledDate(iso: string, locale: UiLocale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/**
 * The offline helpers throw concise Chinese messages. Keep those for zh, and give
 * English readers an equally clear translation for the cases we know about.
 */
function describePackError(error: unknown, isZh: boolean): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const network = /failed to fetch|networkerror|load failed|network request failed|network error/i.test(raw);
  const storage = /transaction|aborted|quota|unknownerror|invalidstate/i.test(raw);
  if (isZh) {
    if (network) return '网络连接中断，请检查网络后重试。';
    if (storage) return '浏览器存储操作失败，请检查可用空间后重试。';
    return raw || '操作失败，请稍后重试。';
  }
  if (network) return 'The connection dropped. Check your network and try again.';
  if (/96\s*MB|超过/.test(raw)) {
    return 'This pack is larger than the 96 MB limit. Split it into smaller packs and try again.';
  }
  if (/解压|unzip/i.test(raw)) {
    return 'This isn’t a valid .lingopack archive. Check that the file isn’t corrupted.';
  }
  if (/清单|manifest/i.test(raw)) {
    return 'The pack’s manifest.json is missing or unreadable. It must declare format “lingoloom.pack” and version 1.';
  }
  if (/data\.json/i.test(raw)) {
    return 'The pack’s data.json is missing or couldn’t be parsed.';
  }
  if (/第三方|lessons 或 scenarios/.test(raw)) {
    return 'Custom packs must include data.json with lessons or scenarios.';
  }
  if (/写入离线|IndexedDB|quota|storage|存储/i.test(raw)) {
    return 'The browser couldn’t save this pack. Free up some storage and try again.';
  }
  if (/请选择/.test(raw)) {
    return 'Please choose a .lingopack (or .zip) file.';
  }
  const http = raw.match(/HTTP\s*(\d+)/i);
  if (http) {
    return `The download failed (HTTP ${http[1]}). This pack may not be available on this site yet — check your connection and try again.`;
  }
  if (/下载数据包|下载/.test(raw)) {
    return 'The download failed. Check your connection, then try again.';
  }
  if (/找不到该离线包/.test(raw)) {
    return 'This pack’s offline data is missing. Try reinstalling it.';
  }
  if (/没有可导出/.test(raw)) {
    return 'There’s no content to export for this language yet.';
  }
  if (storage) return 'The browser’s storage operation failed. Check free space and try again.';
  return raw || 'Something went wrong. Please try again.';
}

function PackSkeleton() {
  return (
    <div className="off-pack off-pack--skeleton" aria-hidden="true">
      <div className="off-pack__cover" />
      <div className="off-pack__body">
        <span className="off-skeleton off-skeleton--line" style={{ width: '34%' }} />
        <span className="off-skeleton off-skeleton--title" />
        <span className="off-skeleton off-skeleton--line" />
        <span className="off-skeleton off-skeleton--line" style={{ width: '86%' }} />
        <span className="off-skeleton off-skeleton--line" style={{ width: '58%' }} />
        <span className="off-skeleton off-skeleton--chips" />
        <span className="off-skeleton off-skeleton--btn" />
      </div>
    </div>
  );
}

export default function OfflinePage() {
  const { locale, isZh, L } = useUiCopy();
  const online = useOnlineStatus();
  const installedPacks = useAppStore((state) => state.installedPacks);
  const learningLanguage = useAppStore((state) => state.profile.learningLanguage);
  const pushToast = useAppStore((state) => state.pushToast);

  /* ---------------------------------------------------------------- */
  /* Catalogue + storage                                               */
  /* ---------------------------------------------------------------- */

  const [packs, setPacks] = useState<PackIndexItem[]>([]);
  const [indexState, setIndexState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const [storageReady, setStorageReady] = useState(false);

  const loadIndex = useCallback(async () => {
    setIndexState('loading');
    try {
      const data = await loadPackIndex();
      setPacks(data);
      setIndexState('ready');
    } catch {
      setIndexState('error');
    }
  }, []);

  useEffect(() => {
    void loadIndex();
  }, [loadIndex]);

  const refreshStorage = useCallback(async () => {
    const estimate = await storageEstimate();
    setStorage(estimate);
    setStorageReady(true);
  }, []);

  useEffect(() => {
    void refreshStorage();
  }, [refreshStorage]);

  /* ---------------------------------------------------------------- */
  /* PWA install prompt                                                */
  /* ---------------------------------------------------------------- */

  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [appInstalled, setAppInstalled] = useState(false);
  const [isStandalone] = useState(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches,
  );

  useEffect(() => {
    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstallPrompt(null);
      setAppInstalled(true);
      const zh = useAppStore.getState().profile.uiLocale === 'zh';
      useAppStore.getState().pushToast(
        zh
          ? '已安装为应用 · 可从桌面或主屏幕直接打开 LingoLoom。'
          : 'App installed · open LingoLoom from your home screen or dock.',
        'success',
      );
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallPrompt(null);
      if (choice.outcome === 'accepted') {
        pushToast(
          L('已开始安装 LingoLoom 应用，请按浏览器提示完成。', 'Installing LingoLoom — follow your browser’s prompt to finish.'),
          'success',
        );
      }
    } catch {
      pushToast(
        L('浏览器没有完成安装，请从浏览器菜单手动添加。', 'The browser didn’t complete the install — use the browser menu to add it instead.'),
        'info',
      );
    }
  };

  /* ---------------------------------------------------------------- */
  /* Starter pack installation                                         */
  /* ---------------------------------------------------------------- */

  const [packPhases, setPackPhases] = useState<Record<string, PackPhase>>({});

  const handleInstall = async (pack: PackIndexItem) => {
    if (packPhases[pack.id]?.status === 'installing') return;
    if (!online) {
      pushToast(L('当前离线，联网后再安装数据包。', 'You’re offline — reconnect to install a pack.'), 'info');
      return;
    }
    const alreadyInstalled = useAppStore.getState().installedPacks.some((item) => item.id === pack.id);
    setPackPhases((prev) => ({ ...prev, [pack.id]: { status: 'installing', progress: 0 } }));
    try {
      await installStarterPack(pack.id, (ratio) => {
        const nextProgress = Math.round(Math.max(0, Math.min(1, ratio)) * 100);
        setPackPhases((prev) => {
          const current = prev[pack.id];
          if (!current || current.status !== 'installing' || current.progress === nextProgress) return prev;
          return { ...prev, [pack.id]: { status: 'installing', progress: nextProgress } };
        });
      });
      setPackPhases((prev) => {
        const next = { ...prev };
        delete next[pack.id];
        return next;
      });
      const displayName = localized(pack.name, locale) || pack.id;
      pushToast(
        alreadyInstalled
          ? L(`已重新安装「${displayName}」· 离线内容已更新。`, `“${displayName}” reinstalled · offline content refreshed.`)
          : L(`已安装「${displayName}」· 现在可以离线学习了。`, `“${displayName}” installed · ready for offline learning.`),
        'success',
      );
      await refreshStorage();
    } catch (error) {
      const message = describePackError(error, isZh);
      setPackPhases((prev) => ({ ...prev, [pack.id]: { status: 'error', message } }));
      pushToast(`${L('安装失败', 'Install failed')} · ${message}`, 'error');
    }
  };

  /* ---------------------------------------------------------------- */
  /* Import / export                                                   */
  /* ---------------------------------------------------------------- */

  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<{ id: string; name: string } | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const dragDepth = useRef(0);
  const importInputRef = useRef<HTMLInputElement>(null);

  const [exportingId, setExportingId] = useState<string | null>(null);
  const [exportingLanguage, setExportingLanguage] = useState(false);
  const [languageExportError, setLanguageExportError] = useState<string | null>(null);

  const handleImportFile = async (file: File | null | undefined) => {
    if (!file || importing) return;
    dragDepth.current = 0;
    setDragActive(false);
    setImportError(null);
    setImportSuccess(null);
    setImporting(true);
    try {
      const result = await installPackFile(file);
      const displayName = result.meta.name?.trim() || file.name;
      setImportSuccess({ id: result.meta.id, name: displayName });
      pushToast(
        L(`已导入「${displayName}」· 已保存到这台设备。`, `“${displayName}” imported · saved on this device.`),
        'success',
      );
      await refreshStorage();
    } catch (error) {
      const message = describePackError(error, isZh);
      setImportError(message);
      pushToast(`${L('导入失败', 'Import failed')} · ${message}`, 'error');
    } finally {
      setImporting(false);
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const handleImportInput = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void handleImportFile(file);
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (importing) return;
    dragDepth.current += 1;
    setDragActive(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragActive(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepth.current = 0;
    setDragActive(false);
    if (importing) return;
    const file = event.dataTransfer?.files?.[0];
    if (file) void handleImportFile(file);
  };

  const handleExportInstalled = async (packId: string, displayName: string) => {
    if (exportingId) return;
    setExportingId(packId);
    try {
      await exportInstalledPack(packId);
      pushToast(
        L(
          `已开始导出「${displayName}」· 请在浏览器下载中查看 .lingopack。`,
          `Export started for “${displayName}” · check your browser downloads for the .lingopack.`,
        ),
        'success',
      );
    } catch (error) {
      pushToast(`${L('导出失败', 'Export failed')} · ${describePackError(error, isZh)}`, 'error');
    } finally {
      setExportingId(null);
    }
  };

  const handleExportLanguage = async () => {
    if (exportingLanguage) return;
    setExportingLanguage(true);
    setLanguageExportError(null);
    try {
      await exportLanguagePack(learningLanguage);
      pushToast(
        L(
          '已开始导出当前语言包 · 请在浏览器下载中查看 .lingopack。',
          'Export started for your language pack · check your browser downloads for the .lingopack.',
        ),
        'success',
      );
    } catch (error) {
      const message = describePackError(error, isZh);
      setLanguageExportError(message);
      pushToast(`${L('导出失败', 'Export failed')} · ${message}`, 'error');
    } finally {
      setExportingLanguage(false);
    }
  };

  /* ---------------------------------------------------------------- */
  /* Remove pack (confirm modal)                                       */
  /* ---------------------------------------------------------------- */

  const [removeTarget, setRemoveTarget] = useState<InstalledPack | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const openRemove = (pack: InstalledPack) => {
    setRemoveError(null);
    setRemoveTarget(pack);
  };

  const closeRemove = () => {
    if (removing) return;
    setRemoveTarget(null);
    setRemoveError(null);
  };

  const confirmRemove = async () => {
    if (!removeTarget || removing) return;
    const target = removeTarget;
    const targetName = nameForInstalled(target);
    setRemoving(true);
    setRemoveError(null);
    try {
      await uninstallPack(target.id);
      setPackPhases((prev) => {
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
      setImportSuccess((prev) => (prev && prev.id === target.id ? null : prev));
      setRemoveTarget(null);
      pushToast(
        L(`已移除「${targetName}」· 音频存储空间已释放。`, `Removed “${targetName}” · audio storage freed.`),
        'success',
      );
      await refreshStorage();
    } catch (error) {
      const message = describePackError(error, isZh);
      setRemoveError(message);
      pushToast(`${L('移除失败', 'Remove failed')} · ${message}`, 'error');
    } finally {
      setRemoving(false);
    }
  };

  /* ---------------------------------------------------------------- */
  /* Derived values                                                    */
  /* ---------------------------------------------------------------- */

  const installedById = useMemo(() => new Map(installedPacks.map((pack) => [pack.id, pack])), [installedPacks]);
  const installedTotalBytes = useMemo(
    () => installedPacks.reduce((sum, pack) => sum + (pack.sizeBytes || 0), 0),
    [installedPacks],
  );
  const enPack = useMemo(
    () => packs.find((pack) => pack.id === 'en-starter') ?? packs.find((pack) => pack.language === 'en'),
    [packs],
  );
  const learningDef = getLanguage(learningLanguage);
  const languageTone = toneFor(learningLanguage);
  const hasInstalled = installedPacks.length > 0;
  const showFirstRun = indexState === 'ready' && !hasInstalled;
  const storagePct = storage && storage.quota > 0 ? Math.min(100, (storage.usage / storage.quota) * 100) : 0;
  const enPhase = enPack ? packPhases[enPack.id] : undefined;
  const enInstalling = enPhase?.status === 'installing';
  const enProgress = enPhase?.status === 'installing' ? enPhase.progress : 0;
  const enMeta = enPack
    ? [
        L(`${enPack.lessonCount} 篇内容`, `${enPack.lessonCount} lessons`),
        enPack.sizeBytes > 0 ? formatBytes(enPack.sizeBytes) : null,
        L('含逐句音频', 'with sentence audio'),
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  function nameForInstalled(pack: InstalledPack): string {
    const def = packs.find((item) => item.id === pack.id) ?? STARTER_PACK_DEFS.find((item) => item.id === pack.id);
    return (def ? localized(def.name, locale) : '') || pack.name;
  }

  function descForInstalled(pack: InstalledPack): string {
    const def = packs.find((item) => item.id === pack.id) ?? STARTER_PACK_DEFS.find((item) => item.id === pack.id);
    return localized(def?.description ?? pack.description, locale);
  }

  function scrollToId(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const removeName = removeTarget ? nameForInstalled(removeTarget) : '';
  const removeIsCustom = removeTarget ? !STARTER_PACK_IDS.has(removeTarget.id) : false;
  const pwaReady = isStandalone || appInstalled;

  /* ---------------------------------------------------------------- */
  /* Render                                                            */
  /* ---------------------------------------------------------------- */

  return (
    <div className="off-page">
      {/* Hero ------------------------------------------------------- */}
      <header className="off-hero">
        <div className="off-hero__copy">
          <div className="eyebrow off-hero__eyebrow">
            <span className="off-hero__eyebrow-mark" aria-hidden="true" />
            OFFLINE PACKS · 离线数据包
          </div>
          <h1 className={`off-hero__title display ${isZh ? 'off-hero__title--zh' : ''}`}>
            {isZh ? (
              <>
                把语言装进口袋，
                <br />
                <em>断网也能练。</em>
              </>
            ) : (
              <>
                Take the language
                <br />
                <em>with you.</em>
              </>
            )}
          </h1>
          <p className="off-hero__sub">
            {L(
              '把课程、逐句音频、词表和短语一次装好，存进这台设备的浏览器。无需注册账号，飞机上、通勤路上，或信号只剩一格的时候，照样开口练。',
              'Tuck lessons, sentence-by-sentence audio, glossaries and phrases into this browser once. No account, no signal needed — learn on planes, on commutes, or when the bars drop to one.',
            )}
          </p>
          <div className="off-hero__chips">
            <span className="off-hero__chip">
              <HardDrive size={14} aria-hidden="true" /> {L('存在本机 IndexedDB', 'Audio blobs in IndexedDB')}
            </span>
            <span className="off-hero__chip">
              <ShieldCheck size={14} aria-hidden="true" /> {L('无需账号 · 不上传', 'No account · no uploads')}
            </span>
            <span className="off-hero__chip">
              <WifiOff size={14} aria-hidden="true" /> {L('断网也能学', 'Works with no signal')}
            </span>
          </div>
        </div>

        <div className="off-hero__art" aria-hidden="true">
          <div className="off-ticket-wrap">
            <div className="off-ticket">
              <div className="off-ticket__art">
                <Artwork variant="train" />
                <div className="off-ticket__art-top">
                  <span className="off-ticket__brand">LINGOLOOM · OFFLINE</span>
                  <span className="off-ticket__service">
                    <TrainFront size={12} /> {L('夜行列车', 'Night train')}
                  </span>
                </div>
                <span className="off-ticket__stamp">
                  <span className="off-ticket__stamp-main">{L('可离线', 'Offline')}</span>
                  <span className="off-ticket__stamp-sub">{L('无需信号', 'No signal needed')}</span>
                </span>
              </div>
              <div className="off-ticket__body">
                <div className="off-ticket__route">
                  <div className="off-ticket__stop">
                    <span className="off-ticket__stop-label">{L('出发', 'From')}</span>
                    <span className="off-ticket__stop-value">{L('这台设备', 'This device')}</span>
                  </div>
                  <div className="off-ticket__rail">
                    <span />
                    <TrainFront size={15} />
                    <span />
                  </div>
                  <div className="off-ticket__stop off-ticket__stop--end">
                    <span className="off-ticket__stop-label">{L('抵达', 'To')}</span>
                    <span className="off-ticket__stop-value">{L('任何地方', 'Anywhere')}</span>
                  </div>
                </div>
                <div className="off-ticket__perf" />
                <div className="off-ticket__foot">
                  <div className="off-ticket__langs">
                    <span>EN</span>
                    <span>ES</span>
                    <span>中</span>
                  </div>
                  <span className="off-ticket__code">{L('LL · 001 · 随时出发', 'LL · 001 · OPEN RETURN')}</span>
                </div>
              </div>
            </div>
          </div>
          <div className="off-hero__note">
            <WifiOff size={13} /> {L('已安装的课程，飞行模式也能播放。', 'Installed lessons play in airplane mode.')}
          </div>
        </div>
      </header>

      {/* Status strip ---------------------------------------------- */}
      <section className="off-status" aria-label={L('连接与设备状态', 'Connection and device status')}>
        <div className={`off-status__cell off-status__cell--net ${online ? 'is-online' : 'is-offline'}`}>
          <span className="off-status__icon">
            {online ? <Wifi size={18} aria-hidden="true" /> : <WifiOff size={18} aria-hidden="true" />}
          </span>
          <div className="off-status__copy">
            <span className="off-status__kicker">{L('连接状态', 'Connection')}</span>
            <span className={`off-status__pill ${online ? 'off-status__pill--online' : 'off-status__pill--offline'}`}>
              <span className="off-status__dot" aria-hidden="true" />
              {online ? L('在线 · 可下载', 'Online · ready to download') : L('离线 · 仍可学习', 'Offline · still learning')}
            </span>
          </div>
        </div>

        <div className="off-status__cell">
          <span className="off-status__icon">
            <Package size={18} aria-hidden="true" />
          </span>
          <div className="off-status__copy">
            <span className="off-status__kicker">{L('已安装数据包', 'Installed packs')}</span>
            <span className="off-status__value">
              {installedPacks.length}
              {indexState === 'ready' ? <small> / {packs.length}</small> : null}
            </span>
            <span className="off-status__sub">
              {installedTotalBytes > 0
                ? L(`共 ${formatBytes(installedTotalBytes)} · 仅在此设备`, `${formatBytes(installedTotalBytes)} on this device`)
                : L('仅保存在这台设备', 'Stored on this device only')}
            </span>
          </div>
        </div>

        <div className="off-status__cell">
          <span className="off-status__icon">
            <HardDrive size={18} aria-hidden="true" />
          </span>
          <div className="off-status__copy">
            <span className="off-status__kicker">{L('浏览器存储', 'Browser storage')}</span>
            {storage ? (
              <>
                <span className="off-status__value">
                  {storage.usage > 0 ? formatStorageBytes(storage.usage) : '0 B'}
                  {storage.quota > 0 ? <small> / {formatStorageBytes(storage.quota)}</small> : null}
                </span>
                {storage.quota > 0 ? (
                  <span
                    className="off-status__bar"
                    role="progressbar"
                    aria-label={L('浏览器存储占用', 'Browser storage used')}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(storagePct)}
                  >
                    <span style={{ width: storage.usage > 0 ? `${Math.max(storagePct, 2)}%` : '0%' }} />
                  </span>
                ) : null}
                <span className="off-status__sub">
                  {storage.quota > 0
                    ? L(
                        `约剩余 ${formatStorageBytes(Math.max(0, storage.quota - storage.usage))}`,
                        `About ${formatStorageBytes(Math.max(0, storage.quota - storage.usage))} free`,
                      )
                    : L('浏览器未提供容量上限', 'No quota reported by this browser')}
                </span>
              </>
            ) : (
              <>
                <span className="off-status__value">{storageReady ? '—' : '…'}</span>
                <span className="off-status__sub">
                  {storageReady
                    ? L('此浏览器不提供存储估算。', 'This browser doesn’t report storage estimates.')
                    : L('正在估算可用空间…', 'Estimating available space…')}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="off-status__cell off-status__cell--pwa">
          <span className="off-status__icon">
            <Smartphone size={18} aria-hidden="true" />
          </span>
          <div className="off-status__copy">
            <span className="off-status__kicker">{L('安装为应用', 'Install as app')}</span>
            {pwaReady ? (
              <span className="off-status__pill off-status__pill--online">
                <CheckCircle2 size={13} aria-hidden="true" /> {L('已安装为应用', 'Installed as app')}
              </span>
            ) : installPrompt ? (
              <>
                <button type="button" className="btn btn--primary btn--sm off-status__install" onClick={() => void handleInstallApp()}>
                  <Download size={14} aria-hidden="true" /> {L('安装为应用', 'Install app')}
                </button>
                <span className="off-status__sub">
                  {L('从桌面直接打开，离线也能进入。', 'Open from your dock or home screen, even offline.')}
                </span>
              </>
            ) : (
              <span className="off-status__tip">
                {L('浏览器菜单 → 添加到主屏幕 / 安装应用', 'Browser menu → Add to Home Screen / Install app')}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* First-run guidance ----------------------------------------- */}
      {showFirstRun ? (
        online ? (
          <section className="off-firstrun off-firstrun--online" aria-labelledby="off-firstrun-title">
            <span className="off-firstrun__icon" aria-hidden="true">
              <Download size={22} />
            </span>
            <div className="off-firstrun__copy">
              <h2 className="off-firstrun__title" id="off-firstrun-title">
                {L('先装一个，再断网。', 'Pack one now. Thank yourself later.')}
              </h2>
              <p>
                {L(
                  '还没有离线数据包。从英语入门包开始——装好之后，飞机上、地铁里都能学。',
                  'No offline packs yet. Start with the English starter pack — once it’s in, planes and subway rides are study time.',
                )}
                {enMeta ? <span className="off-firstrun__meta"> {enMeta}</span> : null}
              </p>
            </div>
            <div className="off-firstrun__action">
              {enPack ? (
                <button
                  type="button"
                  className="btn btn--accent off-firstrun__btn"
                  onClick={() => void handleInstall(enPack)}
                  disabled={enInstalling}
                  aria-busy={enInstalling}
                >
                  {enInstalling ? <Spinner /> : <Download size={16} aria-hidden="true" />}
                  {enInstalling
                    ? L(`正在安装英语包 · ${enProgress}%`, `Installing English · ${enProgress}%`)
                    : enPhase?.status === 'error'
                      ? L('重试安装英语包', 'Retry English pack')
                      : L('安装英语入门包', 'Install English pack')}
                  {!enInstalling ? <ArrowRight size={15} className="btn__arrow" aria-hidden="true" /> : null}
                </button>
              ) : null}
            </div>
          </section>
        ) : (
          <section className="off-firstrun off-firstrun--offline" aria-labelledby="off-firstrun-title">
            <span className="off-firstrun__icon" aria-hidden="true">
              <CloudOff size={22} />
            </span>
            <div className="off-firstrun__copy">
              <h2 className="off-firstrun__title" id="off-firstrun-title">
                {L('现在离线，还没有可用的数据包。', 'You’re offline with no packs yet.')}
              </h2>
              <p>
                {L(
                  '连一次网，安装任意一个入门包，之后断网也能学。连接恢复后，本页的安装按钮会自动亮起。',
                  'Reconnect once, install any starter pack, and you’re set for next time. Install buttons light up again as soon as you’re back online.',
                )}
              </p>
              <div className="off-firstrun__steps">
                <span>
                  <b>01</b> {L('连接网络', 'Reconnect')}
                </span>
                <ArrowRight size={13} aria-hidden="true" />
                <span>
                  <b>02</b> {L('安装入门包', 'Install a starter pack')}
                </span>
                <ArrowRight size={13} aria-hidden="true" />
                <span>
                  <b>03</b> {L('断网也能学', 'Learn offline')}
                </span>
              </div>
            </div>
          </section>
        )
      ) : null}

      {/* 01 · Starter packs ----------------------------------------- */}
      <section className="off-sec" id="off-starter" aria-labelledby="off-starter-title">
        <div className="off-sec__head">
          <div>
            <div className="eyebrow off-sec__eyebrow">
              <span className="off-sec__no">01</span>
              {L('精选入门包', 'Starter packs')}
            </div>
            <h2 className="off-sec__title display" id="off-starter-title">
              {L('挑一个，装进口袋。', 'Pick a language. Pack it.')}
            </h2>
            <p className="off-sec__desc">
              {L(
                '官方精选的三个入门包，每个都含逐句离线音频、语境词表与情景演示脚本。装进浏览器后，断网也能打开内容库学习。',
                'Three hand-built starter packs, each with sentence-level offline audio, contextual glossaries and scripted roleplay demos. Install once and the Library keeps working without a connection.',
              )}
            </p>
          </div>
          <span className="off-sec__meta">
            <Layers size={14} aria-hidden="true" />
            {indexState === 'ready'
              ? L(`${packs.length} 个入门包`, `${packs.length} starter packs`)
              : L('入门数据包', 'Starter packs')}
          </span>
        </div>

        {indexState === 'loading' ? (
          <>
            <div className="off-loading-note" role="status">
              <Spinner /> {L('正在读取本地数据包目录…', 'Reading the pack catalogue…')}
            </div>
            <div className="off-pack-grid" aria-hidden="true">
              {[0, 1, 2].map((index) => (
                <PackSkeleton key={index} />
              ))}
            </div>
          </>
        ) : indexState === 'error' ? (
          <div className="off-inline-panel off-inline-panel--error" role="alert">
            <span className="off-inline-panel__icon">
              <AlertCircle size={20} aria-hidden="true" />
            </span>
            <div className="off-inline-panel__copy">
              <strong>{L('没能读取数据包目录', 'Couldn’t load the pack catalogue')}</strong>
              <p>
                {L(
                  '请检查网络后重试。已安装的离线包不受影响，仍可离线学习。',
                  'Check your connection and try again. Packs you already installed are unaffected and still work offline.',
                )}
              </p>
            </div>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => void loadIndex()}>
              <RefreshCw size={14} aria-hidden="true" /> {L('重试', 'Try again')}
            </button>
          </div>
        ) : (
          <div className="off-pack-grid">
            {packs.map((pack, index) => {
              const lang = getLanguage(pack.language);
              const tone = toneFor(pack.language);
              const installed = installedById.has(pack.id);
              const phase = packPhases[pack.id];
              const installing = phase?.status === 'installing';
              const progress = phase?.status === 'installing' ? phase.progress : 0;
              const errorMessage = phase?.status === 'error' ? phase.message : null;
              const packName = localized(pack.name, locale) || pack.id;
              const exporting = exportingId === pack.id;
              const titleId = `off-pack-${pack.id}-title`;
              return (
                <article
                  key={pack.id}
                  className={`off-pack off-tone--${tone} ${installed ? 'is-installed' : ''}`}
                  aria-labelledby={titleId}
                  aria-busy={installing}
                >
                  <div className="off-pack__cover">
                    <Artwork variant={artFor(pack.language)} />
                    <div className="off-pack__cover-top">
                      <span className="off-pack__lang">
                        <span className="off-pack__lang-code" aria-hidden="true">
                          {lang.badge}
                        </span>
                        {lang.name[locale]}
                      </span>
                      <span className="off-pack__index">
                        {pad2(index + 1)} <small>/ {pad2(packs.length)}</small>
                      </span>
                    </div>
                    {installed ? (
                      <span className="off-pack__stamp">
                        <CheckCircle2 size={13} aria-hidden="true" /> {L('已安装', 'Installed')}
                      </span>
                    ) : null}
                  </div>

                  <div className="off-pack__body">
                    <div className="off-pack__kicker-row">
                      <span className="off-pack__kicker">{L('入门数据包', 'Starter pack')}</span>
                      <span className="off-pack__version">v{pack.packVersion}</span>
                    </div>
                    <h3 className="off-pack__title" id={titleId}>
                      {packName}
                    </h3>
                    <p className="off-pack__desc">{localized(pack.description, locale)}</p>
                    <ul className="off-pack__stats">
                      <li>
                        <BookOpen size={14} aria-hidden="true" />
                        <span>
                          <strong>{pack.lessonCount}</strong> {L('篇内容', 'lessons')}
                        </span>
                      </li>
                      <li>
                        <Headphones size={14} aria-hidden="true" />
                        <span>
                          <strong>{pack.audioCount}</strong> {L('段音频', 'clips')}
                        </span>
                      </li>
                      <li>
                        <Clock3 size={14} aria-hidden="true" />
                        <span>
                          <strong>{pack.durationMin}</strong> {L('分钟', 'min')}
                        </span>
                      </li>
                      {pack.sizeBytes > 0 ? (
                        <li>
                          <HardDrive size={14} aria-hidden="true" />
                          <span>{formatBytes(pack.sizeBytes)}</span>
                        </li>
                      ) : null}
                    </ul>
                    <div className="off-pack__credit">
                      <span>{pack.author}</span>
                      <span className="off-pack__credit-dot" aria-hidden="true" />
                      <span>{pack.license}</span>
                      <span className="off-pack__credit-dot" aria-hidden="true" />
                      <span>{L('含离线音频', 'Audio included')}</span>
                    </div>
                  </div>

                  <div className="off-pack__foot">
                    {installed ? (
                      <div className="off-pack__status">
                        <CheckCircle2 size={15} aria-hidden="true" />
                        <span>{L('已安装 · 可离线学习', 'Installed · ready offline')}</span>
                      </div>
                    ) : null}

                    {installing ? (
                      <div className="off-pack__progress" role="status" aria-live="polite">
                        <ProgressRing
                          value={progress}
                          size={42}
                          stroke={3.5}
                          color="var(--accent)"
                          track="var(--surface-3)"
                          label={L(`下载进度 ${progress}%`, `Download progress ${progress}%`)}
                        >
                          <span className="off-pack__progress-num">
                            {progress}
                            <small>%</small>
                          </span>
                        </ProgressRing>
                        <div className="off-pack__progress-copy">
                          <strong>
                            {progress > 0
                              ? progress >= 99
                                ? L('正在写入离线存储…', 'Writing to offline storage…')
                                : L('正在下载并写入…', 'Downloading & saving…')
                              : L('正在连接数据包…', 'Connecting to the pack…')}
                          </strong>
                          <span
                            className={`progress off-progress ${progress > 0 ? '' : 'off-progress--indeterminate'}`}
                            role="progressbar"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={progress}
                          >
                            <span
                              className="progress__bar"
                              style={progress > 0 ? { width: `${Math.max(3, progress)}%` } : undefined}
                            />
                          </span>
                        </div>
                      </div>
                    ) : null}

                    {errorMessage && !installing ? (
                      <p className="off-pack__error" role="alert">
                        <AlertCircle size={14} aria-hidden="true" />
                        <span>{errorMessage}</span>
                      </p>
                    ) : null}

                    {!installed && !installing ? (
                      <>
                        <button
                          type="button"
                          className="btn btn--primary btn--block"
                          onClick={() => void handleInstall(pack)}
                          disabled={!online}
                        >
                          <Download size={16} aria-hidden="true" />
                          {errorMessage ? L('重试安装', 'Retry installation') : L('安装到本机', 'Install pack')}
                        </button>
                        {!online ? (
                          <p className="off-pack__hint">
                            <WifiOff size={13} aria-hidden="true" />
                            <span>{L('当前离线，联网后即可下载安装。', 'You’re offline — reconnect to download this pack.')}</span>
                          </p>
                        ) : null}
                      </>
                    ) : null}

                    {installed ? (
                      <>
                        <div className="off-pack__actions">
                          <Link to="/library" className="btn btn--primary btn--sm">
                            <BookOpen size={14} aria-hidden="true" />
                            {L('去学习', 'Start learning')}
                            <ArrowRight size={13} aria-hidden="true" />
                          </Link>
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            onClick={() => void handleInstall(pack)}
                            disabled={!online || installing}
                          >
                            <RefreshCw size={13} aria-hidden="true" />
                            {L('重新安装', 'Reinstall')}
                          </button>
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            onClick={() => void handleExportInstalled(pack.id, packName)}
                            disabled={exportingId !== null || installing}
                            aria-busy={exporting}
                          >
                            {exporting ? <Spinner /> : <FileDown size={14} aria-hidden="true" />}
                            {exporting ? L('正在打包…', 'Packing…') : L('导出 .lingopack', 'Export .lingopack')}
                          </button>
                        </div>
                        {!online ? (
                          <p className="off-pack__hint">
                            <WifiOff size={13} aria-hidden="true" />
                            <span>
                              {L(
                                '离线中：已安装内容仍可学习，重新下载需要联网。',
                                'Offline: installed content still works; reinstalling needs a connection.',
                              )}
                            </span>
                          </p>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <p className="off-scope-note">
          <Info size={14} aria-hidden="true" />
          <span>
            {L(
              '离线包包含课程、逐句音频、词表、短语与情景演示脚本；实时 AI 对话、在线词典与翻译仍需联网。',
              'Offline packs cover lessons, sentence audio, glossary, phrases and scripted roleplay demos. Live AI chat, online dictionaries and translation still need a connection.',
            )}
          </span>
        </p>
      </section>

      {/* 02 · Installed packs --------------------------------------- */}
      <section className="off-sec" id="off-installed" aria-labelledby="off-installed-title">
        <div className="off-sec__head">
          <div>
            <div className="eyebrow off-sec__eyebrow">
              <span className="off-sec__no">02</span>
              {L('已安装', 'On this device')}
            </div>
            <h2 className="off-sec__title display" id="off-installed-title">
              {L('已经在你口袋里的。', 'Already in your pocket.')}
            </h2>
            <p className="off-sec__desc">
              {L(
                '这些数据包已保存在这台浏览器里：可以离线学习、导出给别的设备，或随时移除并释放音频存储。',
                'These packs live in this browser — ready offline, ready to export to another device, or removable at any time to free audio storage.',
              )}
            </p>
          </div>
          {hasInstalled ? (
            <span className="off-sec__meta">
              <HardDrive size={14} aria-hidden="true" /> {L('保存在本浏览器', 'Stored in this browser')}
            </span>
          ) : null}
        </div>

        {hasInstalled ? (
          <div className="off-installed">
            <ol className="off-installed__list">
              {installedPacks.map((pack) => {
                const lang = getLanguage(pack.language);
                const tone = toneFor(pack.language);
                const displayName = nameForInstalled(pack);
                const description = descForInstalled(pack);
                const date = formatInstalledDate(pack.installedAt, locale);
                const exporting = exportingId === pack.id;
                const custom = !STARTER_PACK_IDS.has(pack.id);
                return (
                  <li key={pack.id} className={`off-installed__item off-tone--${tone}`}>
                    <span className="off-installed__badge" aria-hidden="true">
                      <strong>{lang.badge}</strong>
                      <small>{L('离线包', 'Pack')}</small>
                    </span>
                    <div className="off-installed__main">
                      <div className="off-installed__head">
                        <div className="off-installed__title-wrap">
                          <div className="off-installed__title-line">
                            <h3>{displayName}</h3>
                            <span className="badge badge--green">
                              <CheckCircle2 size={11} aria-hidden="true" />
                              {L('已安装', 'Installed')}
                            </span>
                            {custom ? <span className="badge badge--outline">{L('自定义', 'Custom')}</span> : null}
                          </div>
                          <div className="off-installed__meta">
                            <span>
                              <BookOpen size={13} aria-hidden="true" />
                              {pack.lessonIds.length} {L('篇内容', 'lessons')}
                            </span>
                            <span>
                              <Headphones size={13} aria-hidden="true" />
                              {pack.audioCount} {L('段音频', 'clips')}
                            </span>
                            {pack.sizeBytes > 0 ? (
                              <span>
                                <HardDrive size={13} aria-hidden="true" />
                                {formatBytes(pack.sizeBytes)}
                              </span>
                            ) : null}
                            <span>
                              <Clock3 size={13} aria-hidden="true" />
                              {date ? L(`安装于 ${date}`, `Installed ${date}`) : L('已安装', 'Installed')}
                            </span>
                            <span className="off-installed__ver">v{pack.version}</span>
                          </div>
                          {description ? <p className="off-installed__desc">{description}</p> : null}
                        </div>
                        <div className="off-installed__actions">
                          <Link to="/library" className="btn btn--primary btn--sm">
                            <BookOpen size={14} aria-hidden="true" />
                            {L('去学习', 'Study')}
                            <ArrowRight size={13} aria-hidden="true" />
                          </Link>
                          <button
                            type="button"
                            className="btn btn--secondary btn--sm"
                            onClick={() => void handleExportInstalled(pack.id, displayName)}
                            disabled={exportingId !== null}
                            aria-busy={exporting}
                          >
                            {exporting ? <Spinner /> : <FileDown size={14} aria-hidden="true" />}
                            {exporting ? L('正在打包…', 'Packing…') : L('导出 .lingopack', 'Export .lingopack')}
                          </button>
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm off-danger"
                            onClick={() => openRemove(pack)}
                            disabled={exportingId !== null}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                            {L('移除', 'Remove')}
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : (
          <div className="off-installed off-installed--empty">
            <EmptyState
              icon={<Package size={24} aria-hidden="true" />}
              title={L('还没有安装任何离线包', 'No offline packs installed yet')}
              description={
                online
                  ? L(
                      '从上面的入门包里挑一个装好——之后断网时，内容库仍然为你开放。',
                      'Install one of the starter packs above, and your Library stays open when the signal doesn’t.',
                    )
                  : L(
                      '现在处于离线状态。连一次网、安装语言包后，就能离线学习。',
                      'You’re offline right now. Reconnect once, install a pack, then learn without a connection.',
                    )
              }
              action={
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => scrollToId('off-starter')}>
                  <Package size={14} aria-hidden="true" /> {L('浏览入门包', 'Browse starter packs')}
                </button>
              }
            />
          </div>
        )}
      </section>

      {/* 03 · Import / export --------------------------------------- */}
      <section className="off-sec" id="off-transfer" aria-labelledby="off-transfer-title">
        <div className="off-sec__head">
          <div>
            <div className="eyebrow off-sec__eyebrow">
              <span className="off-sec__no">03</span>
              {L('导入与导出', 'Import & export')}
            </div>
            <h2 className="off-sec__title display" id="off-transfer-title">
              {L('自己的数据包，自己带走。', 'Bring your own. Take it with you.')}
            </h2>
            <p className="off-sec__desc">
              {L(
                '导入朋友分享的 .lingopack，或把当前语言与已安装的包导出成文件，带到另一台设备。',
                'Import a .lingopack someone shared, or export your current language and installed packs as files to take to another device.',
              )}
            </p>
          </div>
        </div>

        <div className="off-transfer__grid">
          <div className="off-card off-import">
            <div className="off-card__head">
              <span className="off-card__icon" aria-hidden="true">
                <FileArchive size={19} />
              </span>
              <div>
                <h3>{L('导入自定义数据包', 'Import a custom pack')}</h3>
                <p>
                  {L(
                    '把别人做好的 .lingopack 拖进来，或把另一台设备导出的包带过来。',
                    'Drop in a .lingopack made by someone else, or bring over one exported from another device.',
                  )}
                </p>
              </div>
            </div>

            <div
              className={`off-drop ${dragActive ? 'is-dragging' : ''} ${importing ? 'is-busy' : ''}`}
              role="button"
              tabIndex={importing ? -1 : 0}
              aria-label={L('选择或拖入 .lingopack 数据包文件', 'Choose or drop a .lingopack file')}
              aria-disabled={importing}
              aria-busy={importing}
              onClick={(event) => {
                if (importing) return;
                if (event.target === importInputRef.current) return;
                importInputRef.current?.click();
              }}
              onKeyDown={(event) => {
                if (importing) return;
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  importInputRef.current?.click();
                }
              }}
              onDragEnter={handleDragEnter}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <span className="off-drop__icon" aria-hidden="true">
                {importing ? <Spinner large /> : dragActive ? <Upload size={24} /> : <FileArchive size={24} />}
              </span>
              <div className="off-drop__copy">
                <strong>
                  {importing
                    ? L('正在导入并写入离线存储…', 'Importing & saving offline…')
                    : dragActive
                      ? L('松开鼠标，导入数据包', 'Drop to import your pack')
                      : L('把 .lingopack 拖到这里', 'Drop a .lingopack here')}
                </strong>
                <span>
                  {L(
                    '或点击选择文件 · 支持 .lingopack / .zip · 单个不超过 96 MB',
                    'or click to choose a file · .lingopack / .zip · up to 96 MB',
                  )}
                </span>
              </div>
              <span className="off-drop__cta">{importing ? L('请稍候', 'Please wait') : L('选择文件', 'Choose file')}</span>
              <input
                ref={importInputRef}
                type="file"
                accept=".lingopack,.zip"
                className="off-drop__input"
                tabIndex={-1}
                aria-hidden="true"
                onClick={(event) => event.stopPropagation()}
                onChange={handleImportInput}
              />
            </div>

            {importError ? (
              <p className="off-msg off-msg--error" role="alert">
                <AlertCircle size={15} aria-hidden="true" />
                <span>{importError}</span>
              </p>
            ) : null}
            {importSuccess ? (
              <div className="off-msg off-msg--success" role="status">
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>
                  {L(
                    `已导入「${importSuccess.name}」，并加入已安装列表。`,
                    `“${importSuccess.name}” is imported and saved on this device.`,
                  )}
                </span>
                <button type="button" className="off-msg__link" onClick={() => scrollToId('off-installed')}>
                  {L('查看已安装', 'View installed')} <ArrowRight size={13} aria-hidden="true" />
                </button>
              </div>
            ) : null}

            <p className="off-import__note">
              <ShieldCheck size={13} aria-hidden="true" />
              <span>
                {L(
                  '文件只在本机解压与保存，不会上传到任何服务器。',
                  'Files are unzipped and saved on this device only — nothing is uploaded.',
                )}
              </span>
            </p>
          </div>

          <div className="off-card off-export">
            <div className="off-card__head">
              <span className="off-card__icon" aria-hidden="true">
                <FileDown size={19} />
              </span>
              <div>
                <h3>{L('导出当前语言包', 'Export current language pack')}</h3>
                <p>
                  {L(
                    '把当前学习语言的课程、词表、短语与音频打成一个 .lingopack，用于备份或带到别的设备。',
                    'Bundle the language you’re learning — lessons, glossary, phrases and audio — into one .lingopack for backup or another device.',
                  )}
                </p>
              </div>
            </div>

            <div className={`off-export__current off-tone--${languageTone}`}>
              <span className="off-export__badge" aria-hidden="true">
                {learningDef.badge}
              </span>
              <div>
                <span className="off-export__label">{L('当前学习语言', 'Current learning language')}</span>
                <strong>{learningDef.name[locale]}</strong>
              </div>
              <span className="off-export__current-tag">{L('将被打包', 'Included')}</span>
            </div>

            <button
              type="button"
              className="btn btn--secondary btn--block off-export__btn"
              onClick={() => void handleExportLanguage()}
              disabled={exportingLanguage}
              aria-busy={exportingLanguage}
            >
              {exportingLanguage ? (
                <>
                  <Spinner /> {L('正在抓取音频并打包…', 'Fetching audio & packing…')}
                </>
              ) : (
                <>
                  <FileDown size={16} aria-hidden="true" />
                  {L('导出当前语言包', 'Export current language pack')}
                  <span className="off-export__ext">.lingopack</span>
                </>
              )}
            </button>

            {languageExportError ? (
              <p className="off-msg off-msg--error" role="alert">
                <AlertCircle size={15} aria-hidden="true" />
                <span>{languageExportError}</span>
              </p>
            ) : null}

            <p className="off-export__hint">
              <Info size={13} aria-hidden="true" />
              <span>
                {L(
                  '导出会逐段抓取音频，可能需要几秒钟，文件也可能较大。',
                  'Export fetches audio segment by segment, so it can take a few seconds and produce a large file.',
                )}
              </span>
            </p>
            {!online ? (
              <p className="off-export__hint off-export__hint--warn">
                <WifiOff size={13} aria-hidden="true" />
                <span>
                  {L(
                    '当前离线：只能打包浏览器里已缓存的音频；联网后导出更完整。',
                    'You’re offline: only audio already cached in this browser can be packed. Export while online for a complete pack.',
                  )}
                </span>
              </p>
            ) : null}
          </div>
        </div>

        <details className="off-format">
          <summary>
            <span className="off-format__summary">
              <FileArchive size={16} aria-hidden="true" />
              <span>{L('.lingopack 里有什么？', 'What’s inside a .lingopack?')}</span>
              <span className="off-format__tag">{L('ZIP 格式', 'ZIP format')}</span>
            </span>
            <ChevronDown size={16} className="off-format__chev" aria-hidden="true" />
          </summary>
          <div className="off-format__body">
            <p>
              {L(
                '一个 .lingopack 本质上是一个普通的 ZIP 压缩包，结构简单，甚至可以自己动手制作：',
                'A .lingopack is really just a ZIP archive with a small, readable structure — you can even build one by hand:',
              )}
            </p>
            <pre className="off-format__tree" tabIndex={0} aria-label={L('.lingopack 文件结构', '.lingopack file structure')}>
              {isZh
                ? `我的数据包.lingopack
├─ manifest.json   # 名称、语言、版本、作者与课程清单
├─ data.json       # 课程、词表与情景演示脚本（自定义包必需）
└─ audio/          # 逐句音频，如 audio/<lesson-id>/0.mp3`
                : `my-pack.lingopack
├─ manifest.json   # name, language, version, author & lesson list
├─ data.json       # lessons, lexicon & demo scenarios (required for custom packs)
└─ audio/          # sentence audio, e.g. audio/<lesson-id>/0.mp3`}
            </pre>
            <p className="off-format__note">
              {L(
                '自定义数据包必须包含 data.json，并提供 lessons 或 scenarios；音频为可选项，缺少某句音频时，播放器会改为在线加载。',
                'Custom packs must include data.json with lessons or scenarios. Audio is optional — when a sentence’s audio is missing, the player falls back to streaming it.',
              )}
            </p>
            <a
              className="link off-format__link"
              href={PACK_FORMAT_DOCS_URL}
              target="_blank"
              rel="noreferrer noopener"
            >
              {L('阅读完整的数据包格式文档', 'Read the full pack format documentation')}
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </div>
        </details>
      </section>

      {/* 04 · How offline works ------------------------------------- */}
      <section className="off-sec" id="off-how" aria-labelledby="off-how-title">
        <div className="off-how">
          <div className="off-how__head">
            <div className="eyebrow off-how__eyebrow">
              <span className="off-sec__no">04</span>
              {L('离线工作方式', 'How offline works')}
            </div>
            <h2 className="off-how__title display" id="off-how-title">
              {L('断网之后，它是这样工作的。', 'How it works when the signal drops.')}
            </h2>
            <p className="off-how__lead">
              {L(
                '不需要云端账户，也不依赖实时连接。一次下载，三步安心。',
                'No cloud account, no live connection required. One download, and you’re covered in three steps.',
              )}
            </p>
          </div>

          <ol className="off-how__steps">
            <li className="off-how__step">
              <div className="off-how__step-top">
                <span className="off-how__num" aria-hidden="true">
                  01
                </span>
                <span className="off-how__icon" aria-hidden="true">
                  <CloudDownload size={20} />
                </span>
              </div>
              <h3>{L('下载或导入数据包', 'Download or import a pack')}</h3>
              <p>
                {L(
                  '挑一个入门包安装，或把 .lingopack 拖进上面的导入区。',
                  'Install a starter pack, or drop a .lingopack into the import area above.',
                )}
              </p>
            </li>
            <li className="off-how__step">
              <div className="off-how__step-top">
                <span className="off-how__num" aria-hidden="true">
                  02
                </span>
                <span className="off-how__icon" aria-hidden="true">
                  <HardDrive size={20} />
                </span>
              </div>
              <h3>{L('音频与文本存进浏览器', 'Audio + text stay in this browser')}</h3>
              <p>
                {L(
                  '逐句音频以 Blob 存进 IndexedDB，课程文本、词表与短语存进本机存储。',
                  'Sentence audio is saved as blobs in IndexedDB; lesson text, glossary and phrases stay in local storage.',
                )}
              </p>
            </li>
            <li className="off-how__step">
              <div className="off-how__step-top">
                <span className="off-how__num" aria-hidden="true">
                  03
                </span>
                <span className="off-how__icon" aria-hidden="true">
                  <BookOpen size={20} />
                </span>
              </div>
              <h3>{L('打开内容库，离线也能播放', 'Open Library — it still plays')}</h3>
              <p>
                {L(
                  '断网后照常进入内容库，已安装的课程与逐句音频都能学、能听。',
                  'Head to Library without a connection: installed lessons and their sentence audio still play.',
                )}
              </p>
            </li>
          </ol>

          <div className="off-how__scope">
            <div className="off-how__list">
              <h4>
                <CheckCircle2 size={14} aria-hidden="true" /> {L('离线可用', 'Works offline')}
              </h4>
              <ul>
                <li>
                  <Check size={13} aria-hidden="true" />
                  <span>{L('已安装的分级课程与逐句音频', 'Installed graded lessons and sentence audio')}</span>
                </li>
                <li>
                  <Check size={13} aria-hidden="true" />
                  <span>{L('词表、短语与情景演示脚本', 'Glossary, phrases and scripted roleplay demos')}</span>
                </li>
                <li>
                  <Check size={13} aria-hidden="true" />
                  <span>{L('课程文本与双语字幕，离线也能阅读', 'Lesson text and bilingual subtitles, readable offline')}</span>
                </li>
                <li>
                  <Check size={13} aria-hidden="true" />
                  <span>{L('导入 / 导出 .lingopack 文件', 'Importing / exporting .lingopack files')}</span>
                </li>
              </ul>
            </div>
            <div className="off-how__list off-how__list--online">
              <h4>
                <Wifi size={14} aria-hidden="true" /> {L('需要联网', 'Needs a connection')}
              </h4>
              <ul>
                <li>
                  <Wifi size={13} aria-hidden="true" />
                  <span>
                    {L(
                      '实时 AI 对话与教练反馈（离线包中的角色扮演是预写的演示脚本，不是实时 AI）',
                      'Live AI conversation and coach feedback (roleplay in packs is a pre-written demo script, not live AI)',
                    )}
                  </span>
                </li>
                <li>
                  <Wifi size={13} aria-hidden="true" />
                  <span>{L('在线词典与翻译', 'Online dictionary and translation')}</span>
                </li>
                <li>
                  <Wifi size={13} aria-hidden="true" />
                  <span>{L('下载新的数据包与在线音频', 'Downloading new packs and streaming audio')}</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="off-how__foot">
            <div className="off-how__backup">
              <ShieldCheck size={16} aria-hidden="true" />
              <p>
                {L(
                  '想换设备或清理浏览器？到「设置 → 数据」备份学习进度（连续天数、词块、错题）；离线包本身用上方的「导出」带走。清除浏览器站点数据会移除已安装的包。',
                  'Switching devices or clearing your browser? Back up your progress (streak, chunks, error log) in Settings → Data, and carry packs out with Export above. Clearing site data removes installed packs.',
                )}
              </p>
            </div>
            <div className="off-how__actions">
              <Link to="/library" className="btn btn--on-dark">
                <Library size={16} aria-hidden="true" />
                {L('去内容库', 'Open Library')}
                <ArrowRight size={14} className="btn__arrow" aria-hidden="true" />
              </Link>
              <Link to="/settings" className="btn btn--outline-light">
                <Settings size={16} aria-hidden="true" />
                {L('设置 → 数据', 'Settings → Data')}
              </Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="off-footnote">
        <span>
          <ShieldCheck size={13} aria-hidden="true" />
          {L(
            'Local-first · 离线包只保存在这台设备，不会上传到服务器。',
            'Local-first · offline packs live on this device and are never uploaded.',
          )}
        </span>
        <a href={PACK_FORMAT_DOCS_URL} target="_blank" rel="noreferrer noopener" className="off-footnote__link">
          {L('数据包格式文档', 'Pack format docs')} <ArrowUpRight size={12} aria-hidden="true" />
        </a>
      </footer>

      {/* Remove confirmation ---------------------------------------- */}
      <Modal
        open={Boolean(removeTarget)}
        onClose={closeRemove}
        eyebrow={L('移除离线包', 'Remove offline pack')}
        title={L('要把它从这台设备移除吗？', 'Remove this pack from this device?')}
        footer={
          <>
            <button type="button" className="btn btn--ghost" onClick={closeRemove} disabled={removing}>
              {L('先留着', 'Keep it')}
            </button>
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => void confirmRemove()}
              disabled={removing}
              aria-busy={removing}
            >
              {removing ? (
                <>
                  <Spinner /> {L('正在移除…', 'Removing…')}
                </>
              ) : (
                <>
                  <Trash2 size={15} aria-hidden="true" /> {L('移除数据包', 'Remove pack')}
                </>
              )}
            </button>
          </>
        }
      >
        <div className="off-remove">
          <p className="off-remove__lead">
            {L('即将从这台设备移除', 'You’re about to remove')} <strong>{removeName}</strong>
            {L(
              '。已下载的音频、文本与词表会一并删除，之后可以重新安装或导入。',
              '. Its downloaded audio, text and glossary will be deleted from this browser. You can install or import it again later.',
            )}
          </p>
          {removeIsCustom ? (
            <p className="off-remove__note">
              <AlertCircle size={15} aria-hidden="true" />
              <span>
                {L(
                  '这是自定义数据包：它的课程、词表与情景脚本也会从内容库中移除。想保留的话，请先关闭此窗口并导出 .lingopack。',
                  'This is a custom pack: its lessons, glossary and scenarios will also leave your Library. To keep them, close this dialog and export the .lingopack first.',
                )}
              </span>
            </p>
          ) : null}
          <p className="off-remove__note">
            <HardDrive size={15} aria-hidden="true" />
            <span>
              {L(
                '移除后，占用的音频存储空间会被释放；学习进度与复习记录保持不变。',
                'Removing it frees the audio storage it used. Your progress and review history stay untouched.',
              )}
            </span>
          </p>
          {removeError ? (
            <p className="off-msg off-msg--error" role="alert">
              <AlertCircle size={15} aria-hidden="true" />
              <span>{removeError}</span>
            </p>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
