import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  Download,
  Flame,
  Home,
  Languages,
  Layers,
  Library,
  MessageCircle,
  Moon,
  Settings,
  Sun,
  WifiOff,
} from 'lucide-react';
import { Logo } from './Logo';
import { Avatar, ProgressRing, Toaster, useOnlineStatus } from './ui';
import { useAppStore, getDueChunks } from '../store';
import { LANGUAGES, getAccent, getLanguage } from '../data/languages';
import { computeStreak, dateKey, formatLongDate } from '../lib/date';
import { ensureGateway } from '../lib/gateway';
import { useUiCopy } from '../lib/ui';

interface NavItem {
  to: string;
  labelZh: string;
  labelEn: string;
  icon: typeof Home;
  match: (path: string) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', labelZh: '首页', labelEn: 'Home', icon: Home, match: (path) => path === '/' },
  { to: '/talk', labelZh: '对话', labelEn: 'Talk', icon: MessageCircle, match: (path) => path.startsWith('/talk') },
  { to: '/library', labelZh: '内容库', labelEn: 'Library', icon: Library, match: (path) => path.startsWith('/library') },
  { to: '/review', labelZh: '复习', labelEn: 'Review', icon: Layers, match: (path) => path.startsWith('/review') },
  { to: '/translate', labelZh: '翻译台', labelEn: 'Translate', icon: Languages, match: (path) => path.startsWith('/translate') },
  { to: '/offline', labelZh: '离线包', labelEn: 'Offline', icon: Download, match: (path) => path.startsWith('/offline') },
  { to: '/settings', labelZh: '设置', labelEn: 'Settings', icon: Settings, match: (path) => path.startsWith('/settings') },
];

const MOBILE_ITEMS = [NAV_ITEMS[0], NAV_ITEMS[1], NAV_ITEMS[2], NAV_ITEMS[3], NAV_ITEMS[6]];

export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const { locale, L } = useUiCopy();
  const online = useOnlineStatus();
  const profile = useAppStore((state) => state.profile);
  const progress = useAppStore((state) => state.progress);
  const chunks = useAppStore((state) => state.chunks);
  const settings = useAppStore((state) => state.settings);
  const updateProfile = useAppStore((state) => state.updateProfile);
  const [langOpen, setLangOpen] = useState(false);
  const langRef = useRef<HTMLDivElement>(null);

  const dueCount = useMemo(() => getDueChunks({ chunks }).length, [chunks]);
  const streak = useMemo(() => computeStreak(progress), [progress]);
  const todayMin = progress.activity[dateKey()]?.minutes ?? 0;
  const goal = profile.dailyGoalMin;
  const goalPercent = Math.min(100, Math.round((todayMin / Math.max(1, goal)) * 100));
  const language = getLanguage(profile.learningLanguage);
  const accent = getAccent(profile.learningLanguage, profile.accentId);
  const focusMode = location.pathname.startsWith('/talk/session') || (location.pathname.startsWith('/library/') && location.pathname !== '/library');

  useEffect(() => {
    setLangOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    void ensureGateway(useAppStore.getState().settings);
  }, [settings.gatewayUrl, settings.gatewayToken]);

  useEffect(() => {
    if (!langOpen) return;
    const onPointer = (event: MouseEvent) => {
      if (langRef.current && !langRef.current.contains(event.target as Node)) setLangOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLangOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [langOpen]);

  const selectLanguage = (code: typeof profile.learningLanguage) => {
    if (code !== profile.learningLanguage) {
      updateProfile({ learningLanguage: code });
      if (location.pathname.startsWith('/talk/')) navigate('/talk');
      else if (location.pathname.startsWith('/library/')) navigate('/library');
    }
    setLangOpen(false);
  };

  const toggleTheme = () => updateProfile({ theme: profile.theme === 'light' ? 'dark' : 'light' });
  const toggleLocale = () => updateProfile({ uiLocale: locale === 'zh' ? 'en' : 'zh' });

  return (
    <div className={`app-shell ${focusMode ? 'app-shell--focus' : ''}`}>
      <aside className="sidebar" aria-label={L('主导航', 'Main navigation')}>
        <div className="sidebar__top">
          <Link to="/" aria-label="LingoLoom home">
            <Logo onDark />
          </Link>
          <p className="sidebar__tag">A studio for curious mouths.</p>
        </div>

        <nav className="side-nav">
          <div className="side-nav__label">{L('学习空间', 'Your studio')}</div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.match(location.pathname);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`side-link ${active ? 'side-link--active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={17} strokeWidth={1.9} />
                <span>{locale === 'zh' ? item.labelZh : item.labelEn}</span>
                {item.to === '/review' && dueCount > 0 ? <span className="side-link__count">{dueCount}</span> : null}
              </Link>
            );
          })}
        </nav>

        <div className="sidebar__spacer" />

        <div className="sidebar__goal">
          <div className="sidebar__goal-head">
            <span className="sidebar__goal-title">{L('今日节奏', "Today's rhythm")}</span>
            <Flame size={13} style={{ color: 'var(--gold)' }} />
          </div>
          <div className="sidebar__goal-body">
            <ProgressRing
              value={goalPercent}
              size={48}
              stroke={4}
              color="var(--gold)"
              track="rgba(248, 242, 228, 0.16)"
              label={L(`今日目标完成 ${goalPercent}%`, `Daily goal ${goalPercent}% complete`)}
            >
              <span style={{ color: 'var(--sidebar-ink)', fontSize: 11, fontWeight: 750 }}>{goalPercent}%</span>
            </ProgressRing>
            <div style={{ minWidth: 0 }}>
              <div className="sidebar__goal-num">
                {todayMin}
                <small> / {goal} min</small>
              </div>
              <div className="sidebar__goal-copy">
                {todayMin >= goal
                  ? L('今天的节奏，刚刚好。', 'Today’s rhythm is just right.')
                  : L(`再开口 ${Math.max(1, goal - todayMin)} 分钟，就完成今天。`, `${Math.max(1, goal - todayMin)} more minutes to close the day.`)}
              </div>
            </div>
          </div>
        </div>

        <div className="sidebar__profile">
          <Avatar name={profile.name} size="sm" />
          <div className="sidebar__profile-copy">
            <div className="sidebar__profile-name">
              {profile.name}
              {profile.isDemo ? <span className="sidebar__demo">Demo</span> : null}
            </div>
            <div className="sidebar__profile-meta">
              {language.name[locale]} · {accent.label[locale]}
            </div>
          </div>
          <Link to="/settings" className="sidebar__settings" aria-label={L('设置', 'Settings')}>
            <Settings size={17} />
          </Link>
        </div>
      </aside>

      <div className="main-area">
        {!online ? (
          <div className="offline-banner" role="status">
            <WifiOff size={14} />
            {L(
              '离线模式 · 已安装的离线包仍可学习；AI 对话与在线词典需要联网。',
              'Offline mode · Installed packs still work; AI chat and online dictionaries need a connection.',
            )}
          </div>
        ) : null}

        <header className="topbar">
          <div className="topbar__left">
            <Link to="/" className="topbar__mobile-brand" aria-label="LingoLoom home">
              <Logo />
            </Link>
            <div className="topbar__context">
              <span>
                <strong>{formatLongDate(locale)}</strong>
              </span>
              <span className="topbar__dot" />
              <span>{L('本地优先 · 你的数据只属于你', 'Local-first · your data stays yours')}</span>
            </div>
          </div>

          <div className="topbar__right">
            <span className="topbar__streak" title={L('连续学习天数', 'Learning streak')}>
              <Flame size={14} />
              {streak} {L('天连续', 'day streak')}
            </span>
            <Link to="/translate" className="icon-btn topbar__translate" aria-label={L('翻译台', 'Translate')} title={L('翻译台', 'Translate')}>
              <Languages size={18} />
            </Link>

            <div className="topbar__lang" ref={langRef}>
              <button
                type="button"
                className="lang-trigger"
                aria-haspopup="listbox"
                aria-expanded={langOpen}
                onClick={() => setLangOpen((open) => !open)}
                title={L('切换学习语言', 'Change learning language')}
              >
                <span className="lang-trigger__badge">{language.badge}</span>
                <span>{language.name[locale]}</span>
                <span className="lang-trigger__accent">· {accent.label[locale]}</span>
                <ChevronDown size={13} />
              </button>
              {langOpen ? (
                <div className="lang-menu" role="listbox" aria-label={L('选择学习语言', 'Choose a learning language')}>
                  <div className="lang-menu__label">{L('我在学 · I’m learning', 'I’m learning')}</div>
                  {LANGUAGES.map((item) => {
                    const active = item.code === profile.learningLanguage;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        role="option"
                        aria-selected={active}
                        className={`lang-option ${active ? 'lang-option--active' : ''}`}
                        onClick={() => selectLanguage(item.code)}
                      >
                        <span className="lang-option__badge">{item.badge}</span>
                        <span>
                          <span className="lang-option__name">{item.name[locale]}</span>
                          <span className="lang-option__native">{item.nativeName}</span>
                        </span>
                        {active ? <Check size={15} className="lang-option__check" /> : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <button type="button" className="locale-toggle" onClick={toggleLocale} aria-label={L('切换界面语言为英文', 'Switch interface to Chinese')}>
              {locale === 'zh' ? 'EN' : '中文'}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              aria-label={profile.theme === 'light' ? L('切换到夜间模式', 'Switch to dark mode') : L('切换到日间模式', 'Switch to light mode')}
            >
              {profile.theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            <Link to="/settings" aria-label={L('个人设置', 'Profile and settings')} style={{ display: 'inline-flex', marginLeft: 3 }}>
              <Avatar name={profile.name} size="sm" />
            </Link>
          </div>
        </header>

        <div className="page-wrap">
          <Outlet />
        </div>
      </div>

      <nav className="mobile-nav" aria-label={L('移动端导航', 'Mobile navigation')}>
        {MOBILE_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = item.match(location.pathname);
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`mobile-nav__item ${active ? 'mobile-nav__item--active' : ''}`}
              aria-current={active ? 'page' : undefined}
            >
              <Icon size={19} strokeWidth={active ? 2.2 : 1.8} />
              <span>{locale === 'zh' ? item.labelZh : item.labelEn}</span>
            </Link>
          );
        })}
      </nav>
      <Toaster />
    </div>
  );
}
