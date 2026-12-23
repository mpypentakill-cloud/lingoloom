import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  BookOpen,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  Clapperboard,
  Clock,
  Compass,
  Download,
  Film,
  GraduationCap,
  HardDriveDownload,
  Headphones,
  ListMusic,
  MessagesSquare,
  Mic,
  Newspaper,
  RotateCcw,
  Search,
  SearchX,
  Tag,
  WifiOff,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Artwork } from '../components/Artwork';
import { EmptyState, useOnlineStatus } from '../components/ui';
import {
  CEFR_LEVELS,
  LEVEL_LABELS,
  LESSON_TYPES,
  LESSON_TYPE_MAP,
  TOPICS,
  TOPIC_MAP,
} from '../data/catalog';
import { allLessons } from '../data/content';
import { LANGUAGES, getAccent, getLanguage } from '../data/languages';
import { localized, useUiCopy } from '../lib/ui';
import { useAppStore } from '../store';
import type { Cefr, LanguageCode, Lesson, LessonType, Progress, TopicId } from '../types';
import './library.css';

type TypeFilter = LessonType | 'all';
type LevelFilter = Cefr | 'all';
type TopicFilter = TopicId | 'all';

const TYPE_ICONS: Record<LessonType, LucideIcon> = {
  video: Clapperboard,
  podcast: Mic,
  story: BookOpen,
  dialogue: MessagesSquare,
  news: Newspaper,
  film: Film,
};

interface LessonProgressView {
  completed: boolean;
  started: boolean;
  segment: number;
  total: number;
  percent: number;
}

function progressFor(lesson: Lesson, progress: Progress): LessonProgressView {
  const entry = progress.lessonProgress[lesson.id];
  const total = Math.max(1, lesson.segments.length);
  const completed = progress.completedLessonIds.includes(lesson.id) || Boolean(entry?.completedAt);
  const segment = Math.max(0, Math.min(entry?.segment ?? 0, total));
  const started = !completed && segment > 0;
  const percent = completed ? 100 : started ? Math.min(99, Math.max(4, Math.round((segment / total) * 100))) : 0;
  return { completed, started, segment, total, percent };
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export default function LibraryPage() {
  const { locale, isZh, L } = useUiCopy();
  const online = useOnlineStatus();
  const profile = useAppStore((state) => state.profile);
  const progress = useAppStore((state) => state.progress);
  const installedPacks = useAppStore((state) => state.installedPacks);
  const customContent = useAppStore((state) => state.customContent);
  const updateProfile = useAppStore((state) => state.updateProfile);

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [topicFilter, setTopicFilter] = useState<TopicFilter>('all');

  const language: LanguageCode = profile.learningLanguage;
  const languageDef = getLanguage(language);

  const all = useMemo(() => allLessons(customContent), [customContent]);
  const languageLessons = useMemo(() => all.filter((lesson) => lesson.language === language), [all, language]);
  const installedIds = useMemo(
    () => new Set(installedPacks.flatMap((pack) => pack.lessonIds)),
    [installedPacks],
  );
  const universe = useMemo(
    () => (online ? languageLessons : languageLessons.filter((lesson) => installedIds.has(lesson.id))),
    [online, languageLessons, installedIds],
  );

  const ordinalById = useMemo(() => {
    const map = new Map<string, number>();
    languageLessons.forEach((lesson, index) => map.set(lesson.id, index + 1));
    return map;
  }, [languageLessons]);

  const featured = useMemo(() => universe.find((lesson) => lesson.featured) ?? universe[0], [universe]);

  const topicsPresent = useMemo(
    () => TOPICS.filter((topic) => universe.some((lesson) => lesson.topics.includes(topic.id))).map((topic) => topic.id),
    [universe],
  );
  const levelsPresent = useMemo(
    () => CEFR_LEVELS.filter((level) => universe.some((lesson) => lesson.level === level)),
    [universe],
  );
  const typeCounts = useMemo(() => {
    const counts: Record<LessonType, number> = { video: 0, podcast: 0, story: 0, dialogue: 0, news: 0, film: 0 };
    universe.forEach((lesson) => {
      counts[lesson.type] += 1;
    });
    return counts;
  }, [universe]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return universe.filter((lesson) => {
      if (typeFilter !== 'all' && lesson.type !== typeFilter) return false;
      if (levelFilter !== 'all' && lesson.level !== levelFilter) return false;
      if (topicFilter !== 'all' && !lesson.topics.includes(topicFilter)) return false;
      if (!needle) return true;
      const typeDef = LESSON_TYPE_MAP[lesson.type];
      const haystack = [
        lesson.title,
        lesson.level,
        lesson.subtitle.zh,
        lesson.subtitle.en,
        lesson.summary.zh,
        lesson.summary.en,
        typeDef.label.zh,
        typeDef.label.en,
        ...lesson.topics.flatMap((topic) => [TOPIC_MAP[topic].label.zh, TOPIC_MAP[topic].label.en]),
        ...lesson.keyPhrases.map((phrase) => phrase.text),
        ...lesson.segments.flatMap((segment) => Object.keys(segment.glossary ?? {})),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [universe, query, typeFilter, levelFilter, topicFilter]);

  const filtersActive = query.trim() !== '' || typeFilter !== 'all' || levelFilter !== 'all' || topicFilter !== 'all';

  const prevLanguage = useRef(language);
  useEffect(() => {
    if (prevLanguage.current !== language) {
      prevLanguage.current = language;
      setQuery('');
      setTypeFilter('all');
      setLevelFilter('all');
      setTopicFilter('all');
    }
  }, [language]);

  const resetFilters = () => {
    setQuery('');
    setTypeFilter('all');
    setLevelFilter('all');
    setTopicFilter('all');
  };

  const otherLanguages = useMemo(
    () => LANGUAGES.filter((item) => item.code !== language && all.some((lesson) => lesson.language === item.code)),
    [all, language],
  );

  const featuredProgress = featured ? progressFor(featured, progress) : null;
  const featuredAccent = featured ? getAccent(featured.language, featured.accentId) : null;
  const featuredOffline = featured ? installedIds.has(featured.id) : false;
  const featuredOrdinal = featured ? ordinalById.get(featured.id) ?? 1 : 1;

  const offlineBlocked = !online && universe.length === 0;
  const unsupportedLanguage = online && languageLessons.length === 0;

  return (
    <div className="lib-page">
      <header className="lib-masthead">
        <div className="lib-masthead__top">
          <span className="eyebrow lib-masthead__eyebrow">
            <span className="lib-masthead__seal" aria-hidden="true">
              {isZh ? '语' : 'LL'}
            </span>
            {isZh ? 'THE LIBRARY · i+1 分级内容库' : 'THE LIBRARY · i+1 GRADED CONTENT'}
          </span>
          <span className="lib-masthead__issue">
            {L(
              `${languageDef.name.zh} · 第 01 卷 · ${languageLessons.length} 篇`,
              `${languageDef.name.en} · Vol. 01 · ${languageLessons.length} pieces`,
            )}
          </span>
        </div>

        <div className="lib-masthead__grid">
          <h1 className="display lib-masthead__title">
            {isZh ? (
              <>
                只比你现在的水平，
                <br />
                <em>难一点点</em>。
              </>
            ) : (
              <>
                A little harder than <em>yesterday</em>.
              </>
            )}
          </h1>
          <div className="lib-masthead__aside">
            <p className="lib-masthead__lede">
              {L(
                '每一篇都只比你现在的水平多一点点生词、一点点语速。挑一篇大意听得懂、又有一两处值得停下来想的——那就是今天最好的材料。',
                'Each piece sits just past where you are: a few new words, a slightly quicker voice, one or two things worth pausing for. The right lesson today is the one you almost understand.',
              )}
            </p>
            <div className="lib-iplus">
              <span className="lib-iplus__badge" aria-hidden="true">
                i+1
              </span>
              <div className="lib-iplus__copy">
                <strong>{L('i+1：可理解输入 + 一点点挑战', 'i+1: comprehensible input + a little stretch')}</strong>
                <span>
                  {L(
                    '大部分听得懂，只有一点点是新的——进步就发生在这条缝里。',
                    'Most of it lands easily; just a little is new. That’s where progress lives.',
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="lib-masthead__strip">
          <span>
            <AudioLines size={14} aria-hidden="true" />
            {L(`${languageLessons.length} 篇分级内容 · 6 种形式`, `${languageLessons.length} graded pieces · 6 formats`)}
          </span>
          <span>
            <Clock size={14} aria-hidden="true" />
            {L('每篇 3–6 分钟，刚好一段通勤', '3–6 minutes each — one commute, exactly')}
          </span>
          <span className="lib-masthead__strip-end">
            {L('听 · 点词 · 收藏', 'Listen · tap a word · keep it')}
          </span>
        </div>
      </header>

      {!online ? (
        <div className="lib-offline" role="status">
          <span className="lib-offline__icon" aria-hidden="true">
            <WifiOff size={17} />
          </span>
          <div className="lib-offline__copy">
            <strong>
              {offlineBlocked
                ? L('离线中 · 这个语言还没有可用的离线课程', 'Offline · no downloaded lessons for this language yet')
                : L(
                    `离线中 · 只显示已下载的 ${universe.length} 篇`,
                    `Offline · showing the ${universe.length} downloaded ${universe.length === 1 ? 'lesson' : 'lessons'} only`,
                  )}
            </strong>
            <span>
              {L(
                '已安装的离线包照常可听可查词；联网后可以看到全部内容。',
                'Downloaded packs keep working, word lookup included. Reconnect to see everything.',
              )}
            </span>
          </div>
          <Link to="/offline" className="lib-offline__link">
            {L('管理离线包', 'Manage offline packs')}
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      ) : null}

      {offlineBlocked ? (
        <div className="lib-empty lib-empty--page">
          <EmptyState
            icon={<WifiOff size={26} />}
            title={L('离线时，只带得走已经下载的课。', 'Offline, only downloaded lessons come along.')}
            description={L(
              '当前语言还没有安装离线包。先去离线包页面下载这个语言的音频与语块，断网也能照常学习。',
              'This language doesn’t have an offline pack installed yet. Grab its audio and phrases on the Offline page and keep learning without a connection.',
            )}
            action={
              <Link to="/offline" className="btn btn--primary">
                <Download size={16} aria-hidden="true" />
                {L('去下载离线包', 'Get offline packs')}
              </Link>
            }
          />
        </div>
      ) : unsupportedLanguage ? (
        <div className="lib-empty lib-empty--page">
          <EmptyState
            icon={<Compass size={26} />}
            title={L('这门语言的内容，还在装订中。', 'This language’s issue is still at the bindery.')}
            description={L(
              '编辑们正在写这一门语言的 i+1 内容。先换一门已经印好的语言，或者回首页继续练习。',
              'Our editors are still writing this language’s i+1 pieces. Switch to one that’s already printed, or keep practising from the home page.',
            )}
            action={
              otherLanguages.length ? (
                <div className="lib-langswap">
                  {otherLanguages.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => updateProfile({ learningLanguage: item.code })}
                    >
                      <span className="lib-langswap__badge" aria-hidden="true">
                        {item.badge}
                      </span>
                      {item.nativeName}
                    </button>
                  ))}
                </div>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
          {featured && featuredProgress && featuredAccent ? (
            <section aria-labelledby="lib-featured-title">
              <div className="lib-section-head">
                <span className="eyebrow lib-section-head__eyebrow">
                  <span className="lib-section-head__rule" aria-hidden="true" />
                  {featured.featured
                    ? L('本期精选 · THE COVER STORY', 'THE COVER STORY · FEATURED')
                    : L('从这里开始 · START HERE', 'START HERE · FROM THIS ISSUE')}
                </span>
                <span className="lib-section-head__note">
                  {L(`第 ${pad2(featuredOrdinal)} 篇 / 共 ${languageLessons.length} 篇`, `No. ${pad2(featuredOrdinal)} of ${languageLessons.length}`)}
                </span>
              </div>

              <article className="lib-hero">
                <Link
                  to={`/library/${featured.id}`}
                  className="lib-hero__art"
                  aria-label={L(`打开《${featured.title}》`, `Open ${featured.title}`)}
                >
                  <Artwork variant={featured.art} />
                  <div className="lib-hero__art-top">
                    <span className="lib-hero__stamp">
                      {featured.featured ? L('封面故事', 'Cover story') : L('本期推荐', 'Editor’s pick')}
                    </span>
                    <span className="lib-pill lib-pill--glass">
                      <TypeIcon type={featured.type} />
                      {localized(LESSON_TYPE_MAP[featured.type].label, locale)}
                    </span>
                  </div>
                  <div className="lib-hero__art-foot">
                    <span className="lib-pill lib-pill--cream">{featured.level}</span>
                    <span className="lib-pill lib-pill--glass">
                      <Clock size={13} aria-hidden="true" />
                      {featured.durationMin} {L('分钟', 'min')}
                    </span>
                    {featuredOffline ? (
                      <span className="lib-pill lib-pill--glass lib-pill--offline">
                        <HardDriveDownload size={13} aria-hidden="true" />
                        {L('已离线', 'Offline')}
                      </span>
                    ) : null}
                    <span className="lib-hero__art-no" aria-hidden="true">
                      No. {pad2(featuredOrdinal)}
                    </span>
                  </div>
                </Link>

                <div className="lib-hero__body">
                  <div className="lib-hero__kicker">
                    <span className="eyebrow eyebrow--accent">
                      {featuredProgress.completed
                        ? L('已完成 · 温故知新', 'Completed · worth a second listen')
                        : featuredProgress.started
                          ? L('继续上次的进度', 'Pick up where you left off')
                          : L('今天的 i+1', 'Today’s i+1')}
                    </span>
                    <span className="lib-hero__accent">
                      {featuredAccent.label[locale]} · {languageDef.nativeName}
                    </span>
                  </div>

                  <h2 id="lib-featured-title" className="lib-hero__title">
                    <Link to={`/library/${featured.id}`}>{featured.title}</Link>
                  </h2>
                  <p className="lib-hero__subtitle">{localized(featured.subtitle, locale)}</p>
                  <p className="lib-hero__summary">{localized(featured.summary, locale)}</p>

                  <div className="lib-hero__topics">
                    {featured.topics.slice(0, 4).map((topic) => (
                      <span key={topic} className="lib-tag">
                        {localized(TOPIC_MAP[topic].label, locale)}
                      </span>
                    ))}
                  </div>

                  <div className="lib-hero__meta">
                    <span>
                      <GraduationCap size={14} aria-hidden="true" />
                      {LEVEL_LABELS[featured.level][locale]}
                    </span>
                    <span>
                      <ListMusic size={14} aria-hidden="true" />
                      {L(`${featured.segments.length} 句`, `${featured.segments.length} lines`)}
                    </span>
                    <span>
                      <Headphones size={14} aria-hidden="true" />
                      {L(`朗读 · ${featuredAccent.region}`, `Narrated · ${featuredAccent.region}`)}
                    </span>
                  </div>

                  {featuredProgress.started || featuredProgress.completed ? (
                    <div className="lib-hero__progress">
                      <div className="lib-hero__progress-head">
                        <span>
                          {featuredProgress.completed
                            ? L('这一篇已经学完', 'You’ve finished this one')
                            : L(
                                `上次停在第 ${Math.min(featuredProgress.segment + 1, featuredProgress.total)} 句`,
                                `You stopped at line ${Math.min(featuredProgress.segment + 1, featuredProgress.total)}`,
                              )}
                        </span>
                        <strong>{featuredProgress.percent}%</strong>
                      </div>
                      <div className="progress progress--green">
                        <div className="progress__bar" style={{ width: `${featuredProgress.percent}%` }} />
                      </div>
                    </div>
                  ) : null}

                  <div className="lib-hero__actions">
                    <Link to={`/library/${featured.id}`} className="btn btn--accent btn--lg lib-hero__cta">
                      {featuredProgress.completed
                        ? L('再听一遍', 'Listen again')
                        : featuredProgress.started
                          ? L('继续这一篇', 'Keep listening')
                          : L('打开这一篇', 'Open the lesson')}
                      <ArrowRight size={17} aria-hidden="true" />
                    </Link>
                    {featuredOffline ? (
                      <span className="lib-hero__offline-note">
                        <HardDriveDownload size={15} aria-hidden="true" />
                        {L('已离线 · 断网也能听', 'Offline · yours without a connection')}
                      </span>
                    ) : (
                      <span className="lib-hero__hint">
                        {L('可调字幕 · 点词查义 · 3 个语块', 'Captions · word lookup · 3 key phrases')}
                      </span>
                    )}
                  </div>
                </div>
              </article>
            </section>
          ) : null}

          <section id="library-index" className="lib-browse" aria-labelledby="lib-browse-title">
            <div className="lib-browse__head">
              <div>
                <span className="eyebrow">
                  <span className="lib-section-head__rule" aria-hidden="true" />
                  {L('翻翻这一期 · BROWSE THE ISSUE', 'BROWSE THE ISSUE · FIND YOUR NEXT PIECE')}
                </span>
                <h2 id="lib-browse-title" className="display lib-browse__title">
                  {L('挑一篇，刚好够得着。', 'Pick one just within reach.')}
                </h2>
              </div>
              <p className="lib-browse__count" aria-live="polite">
                {filtersActive
                  ? L(`筛出 ${filtered.length} 篇 · 共 ${universe.length} 篇`, `${filtered.length} of ${universe.length} lessons`)
                  : L(`共 ${universe.length} 篇 · 按 i+1 手工排序`, `${universe.length} lessons · graded by hand to i+1`)}
              </p>
            </div>

            <div className="lib-filters">
              <div className="lib-filters__row">
                <div className="lib-search">
                  <Search size={17} aria-hidden="true" />
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={L('搜索标题、主题或关键词…', 'Search titles, topics or key phrases…')}
                    aria-label={L('搜索课程', 'Search lessons')}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {query ? (
                    <button
                      type="button"
                      className="lib-search__clear"
                      onClick={() => setQuery('')}
                      aria-label={L('清空搜索', 'Clear search')}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>

                <label className="lib-topic">
                  <Tag size={15} aria-hidden="true" />
                  <span className="sr-only">{L('按主题筛选', 'Filter by topic')}</span>
                  <select
                    value={topicFilter}
                    onChange={(event) => setTopicFilter(event.target.value as TopicFilter)}
                    aria-label={L('按主题筛选', 'Filter by topic')}
                  >
                    <option value="all">{L('全部主题', 'All topics')}</option>
                    {topicsPresent.map((topic) => (
                      <option key={topic} value={topic}>
                        {localized(TOPIC_MAP[topic].label, locale)}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} aria-hidden="true" />
                </label>
              </div>

              <div className="lib-filters__row lib-filters__row--chips">
                <div className="lib-filtergroup">
                  <span className="lib-filtergroup__label">{L('形式', 'Format')}</span>
                  <div className="lib-chips" role="group" aria-label={L('按内容形式筛选', 'Filter by format')}>
                    <button
                      type="button"
                      className={`chip lib-chip ${typeFilter === 'all' ? 'chip--active' : ''}`}
                      aria-pressed={typeFilter === 'all'}
                      onClick={() => setTypeFilter('all')}
                    >
                      {L('全部', 'All')}
                      <span className="lib-chip__n">{universe.length}</span>
                    </button>
                    {LESSON_TYPES.map((type) => {
                      const Icon = TYPE_ICONS[type.id];
                      const count = typeCounts[type.id];
                      const active = typeFilter === type.id;
                      return (
                        <button
                          key={type.id}
                          type="button"
                          className={`chip lib-chip ${active ? 'chip--active' : ''}`}
                          aria-pressed={active}
                          disabled={count === 0 && !active}
                          title={count === 0 ? L('这个语言暂时没有这类内容', 'No lessons of this format here yet') : undefined}
                          onClick={() => setTypeFilter(active ? 'all' : type.id)}
                        >
                          <Icon size={14} aria-hidden="true" />
                          {localized(type.label, locale)}
                          <span className="lib-chip__n">{count}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="lib-filtergroup">
                  <span className="lib-filtergroup__label">{L('等级', 'Level')}</span>
                  <div className="lib-chips" role="group" aria-label={L('按等级筛选', 'Filter by level')}>
                    <button
                      type="button"
                      className={`chip lib-chip ${levelFilter === 'all' ? 'chip--active' : ''}`}
                      aria-pressed={levelFilter === 'all'}
                      onClick={() => setLevelFilter('all')}
                    >
                      {L('全部等级', 'All levels')}
                    </button>
                    {levelsPresent.map((level) => {
                      const active = levelFilter === level;
                      return (
                        <button
                          key={level}
                          type="button"
                          className={`chip lib-chip lib-chip--level ${active ? 'chip--active' : ''}`}
                          aria-pressed={active}
                          aria-label={LEVEL_LABELS[level][locale]}
                          onClick={() => setLevelFilter(active ? 'all' : level)}
                        >
                          {level}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {filtersActive ? (
                <div className="lib-filters__active">
                  <span className="lib-filters__active-label">
                    {L('已经帮你筛过一遍', 'Narrowed down for you')}
                    {typeFilter !== 'all' ? ` · ${localized(LESSON_TYPE_MAP[typeFilter].label, locale)}` : ''}
                    {levelFilter !== 'all' ? ` · ${levelFilter}` : ''}
                    {topicFilter !== 'all' ? ` · ${localized(TOPIC_MAP[topicFilter].label, locale)}` : ''}
                    {query.trim() ? ` · “${query.trim()}”` : ''}
                  </span>
                  <button type="button" className="lib-reset" onClick={resetFilters}>
                    <RotateCcw size={13} aria-hidden="true" />
                    {L('清空筛选', 'Clear filters')}
                  </button>
                </div>
              ) : null}
            </div>

            {filtered.length ? (
              <div className="lib-grid">
                {filtered.map((lesson, index) => (
                  <LessonCard
                    key={lesson.id}
                    lesson={lesson}
                    locale={locale}
                    L={L}
                    index={index}
                    ordinal={ordinalById.get(lesson.id) ?? index + 1}
                    progressView={progressFor(lesson, progress)}
                    offline={installedIds.has(lesson.id)}
                  />
                ))}
              </div>
            ) : (
              <div className="lib-empty">
                <EmptyState
                  icon={<SearchX size={26} />}
                  title={L('没有找到刚好这一篇。', 'Nothing quite matches — yet.')}
                  description={L(
                    '换一个关键词，或者放宽一个筛选条件。也可以清空筛选，从这一期的第一篇重新翻起。',
                    'Try a different word, or loosen one of the filters. Clear them and flip back to the first page of the issue.',
                  )}
                  action={
                    <button type="button" className="btn btn--secondary" onClick={resetFilters}>
                      <RotateCcw size={15} aria-hidden="true" />
                      {L('清空筛选', 'Clear filters')}
                    </button>
                  }
                />
              </div>
            )}
          </section>

          {universe.length > 0 ? (
            <section className="lib-note" aria-labelledby="lib-note-title">
              <div className="lib-note__lead">
                <span className="eyebrow lib-note__eyebrow">
                  <Bookmark size={13} aria-hidden="true" />
                  {L('编者手记 · A NOTE FROM THE EDITORS', 'A NOTE FROM THE EDITORS')}
                </span>
                <h2 id="lib-note-title" className="display lib-note__title">
                  {L('读一点点，留下一点点。', 'Read a little. Keep a little.')}
                </h2>
                <p className="lib-note__copy">
                  {L(
                    '我们把每一篇都写成刚刚好的坡度：不查词典也能跟上大意，但总有一两个词、一种说法值得你停下来。听一遍，点几个词，带走一句话——今天的学习就成立了。',
                    'We pitch every piece on a gentle slope: you can follow the gist without a dictionary, yet a word or a turn of phrase will always make you pause. Listen once, tap a few words, carry one line away — that’s a day of learning, done.',
                  )}
                </p>
                <span className="lib-note__colophon">
                  LingoLoom Press · {L('全部内容原创，按 i+1 手工分级', 'Every piece is original and graded by hand to i+1')}
                </span>
              </div>
              <ol className="lib-note__steps">
                <li>
                  <span className="lib-note__num" aria-hidden="true">
                    01
                  </span>
                  <div>
                    <strong>{L('先听一遍，不看字', 'Listen once, eyes off the words')}</strong>
                    <p>
                      {L(
                        '打开“无字幕”，让耳朵先认一认节奏和连读。听不懂也没关系，抓住大意就好。',
                        'Switch captions off and let your ear find the rhythm. Missing a word is fine — just catch the gist.',
                      )}
                    </p>
                  </div>
                </li>
                <li>
                  <span className="lib-note__num" aria-hidden="true">
                    02
                  </span>
                  <div>
                    <strong>{L('点任意一个词', 'Tap any word')}</strong>
                    <p>
                      {L(
                        '看它在“这句话里”的意思，比背一条孤零零的词典释义更管用。',
                        'See what it means in this line — far more useful than memorising a lone dictionary entry.',
                      )}
                    </p>
                  </div>
                </li>
                <li>
                  <span className="lib-note__num" aria-hidden="true">
                    03
                  </span>
                  <div>
                    <strong>{L('把好句子带走', 'Keep the good phrase')}</strong>
                    <p>
                      {L(
                        '收藏到语块本，完成本课时重点语块自动入库。下次开口，它会自己回来找你。',
                        'Save it to your phrasebook; finishing a lesson files its key phrases automatically. It will find you when you next speak.',
                      )}
                    </p>
                  </div>
                </li>
              </ol>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

function TypeIcon({ type }: { type: LessonType }) {
  const Icon = TYPE_ICONS[type];
  return <Icon size={14} aria-hidden="true" />;
}

function LessonCard({
  lesson,
  locale,
  L,
  index,
  ordinal,
  progressView,
  offline,
}: {
  lesson: Lesson;
  locale: 'zh' | 'en';
  L: (zh: string, en: string) => string;
  index: number;
  ordinal: number;
  progressView: LessonProgressView;
  offline: boolean;
}) {
  const { completed, started, percent } = progressView;
  const typeDef = LESSON_TYPE_MAP[lesson.type];
  const stateLabel = completed
    ? L('已完成 · 再听一遍', 'Completed · listen again')
    : started
      ? L('继续学习', 'Continue')
      : L('开始学习', 'Start lesson');

  return (
    <article
      className={`lib-card ${completed ? 'lib-card--done' : ''} ${started ? 'lib-card--started' : ''}`}
      style={{ '--i': Math.min(index, 8) } as CSSProperties}
    >
      <Link to={`/library/${lesson.id}`} className="lib-card__link">
        <div className="lib-card__art">
          <Artwork variant={lesson.art} className="lib-card__artwork" />
          <div className="lib-card__top">
            <span className="lib-card__type">
              <TypeIcon type={lesson.type} />
              {localized(typeDef.label, locale)}
            </span>
            <span className="lib-card__level" aria-label={LEVEL_LABELS[lesson.level][locale]}>
              {lesson.level}
            </span>
          </div>
          <div className="lib-card__bottom">
            <span className="lib-card__no">No. {pad2(ordinal)}</span>
            {completed ? (
              <span className="lib-card__flag lib-card__flag--done">
                <CheckCircle2 size={12} aria-hidden="true" />
                {L('已完成', 'Done')}
              </span>
            ) : null}
            {offline ? (
              <span className="lib-card__flag">
                <HardDriveDownload size={12} aria-hidden="true" />
                {L('已离线', 'Offline')}
              </span>
            ) : null}
          </div>
        </div>

        <div className="lib-card__body">
          <div className="lib-card__meta">
            <span>
              <Clock size={13} aria-hidden="true" />
              {lesson.durationMin} {L('分钟', 'min')}
            </span>
            <span className="lib-card__dot" aria-hidden="true" />
            <span>
              <ListMusic size={13} aria-hidden="true" />
              {L(`${lesson.segments.length} 句`, `${lesson.segments.length} lines`)}
            </span>
            {lesson.keyPhrases.length ? (
              <>
                <span className="lib-card__dot" aria-hidden="true" />
                <span>
                  <Bookmark size={12} aria-hidden="true" />
                  {L(`${lesson.keyPhrases.length} 个语块`, `${lesson.keyPhrases.length} phrases`)}
                </span>
              </>
            ) : null}
          </div>

          <h3 className="lib-card__title">{lesson.title}</h3>
          <p className="lib-card__subtitle">{localized(lesson.subtitle, locale)}</p>

          <div className="lib-card__tags">
            {lesson.topics.slice(0, 3).map((topic) => (
              <span key={topic} className="lib-card__tag">
                #{localized(TOPIC_MAP[topic].label, locale)}
              </span>
            ))}
          </div>

          {started || completed ? (
            <div className="lib-card__progress">
              <div className="lib-card__progress-head">
                <span>{completed ? L('这一篇已学完', 'Finished') : L('上次停下的地方', 'Where you stopped')}</span>
                <strong>{percent}%</strong>
              </div>
              <div className="progress progress--green">
                <div className="progress__bar" style={{ width: `${percent}%` }} />
              </div>
            </div>
          ) : null}

          <div className="lib-card__foot">
            <span className="lib-card__state">{stateLabel}</span>
            <span className="lib-card__arrow" aria-hidden="true">
              <ArrowUpRight size={16} />
            </span>
          </div>
        </div>
      </Link>
    </article>
  );
}
