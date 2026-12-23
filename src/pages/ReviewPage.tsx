import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  Download,
  Layers,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { Artwork } from '../components/Artwork';
import { EmptyState, Modal, ProgressRing } from '../components/ui';
import { useAppStore, getDueChunks } from '../store';
import { ERROR_CATEGORIES, ERROR_CATEGORY_MAP } from '../data/catalog';
import { getAccent, getLanguage } from '../data/languages';
import type { Chunk, ErrorCategory, ErrorEntry, ReviewGrade } from '../types';
import { speakText, stopSpeaking } from '../lib/audio';
import { dateKey, formatMonthDay, formatRelativeDue } from '../lib/date';
import { downloadJson } from '../lib/offline';
import { useUiCopy } from '../lib/ui';
import './review.css';

type ReviewTab = 'chunks' | 'errors';
type MasteryFilter = 'all' | 'open' | 'mastered';

const GRADE_META: Array<{ grade: ReviewGrade; key: string; zh: string; en: string }> = [
  { grade: 'again', key: '1', zh: '重来', en: 'Again' },
  { grade: 'hard', key: '2', zh: '困难', en: 'Hard' },
  { grade: 'good', key: '3', zh: '不错', en: 'Good' },
  { grade: 'easy', key: '4', zh: '简单', en: 'Easy' },
];

function intervalPreview(chunk: Chunk, grade: ReviewGrade): string {
  switch (grade) {
    case 'again':
      return '10 min';
    case 'hard':
      return `+${Math.max(1, Math.round((chunk.intervalDays || 1) * 1.2))}d`;
    case 'good':
      return `+${chunk.intervalDays <= 0 ? 1 : Math.max(1, Math.round(chunk.intervalDays * chunk.ease))}d`;
    case 'easy':
      return `+${Math.max(3, Math.round((chunk.intervalDays || 1) * chunk.ease * 1.5))}d`;
  }
}

export default function ReviewPage() {
  const { locale, L } = useUiCopy();
  const profile = useAppStore((state) => state.profile);
  const settings = useAppStore((state) => state.settings);
  const progress = useAppStore((state) => state.progress);
  const chunks = useAppStore((state) => state.chunks);
  const errors = useAppStore((state) => state.errors);
  const reviewChunk = useAppStore((state) => state.reviewChunk);
  const removeChunk = useAppStore((state) => state.removeChunk);
  const addError = useAppStore((state) => state.addError);
  const toggleErrorMastered = useAppStore((state) => state.toggleErrorMastered);
  const removeError = useAppStore((state) => state.removeError);
  const pushToast = useAppStore((state) => state.pushToast);

  const [tab, setTab] = useState<ReviewTab>('chunks');
  const [queue, setQueue] = useState<string[]>([]);
  const [initialCount, setInitialCount] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [counts, setCounts] = useState<Record<ReviewGrade, number>>({ again: 0, hard: 0, good: 0, easy: 0 });
  const [roundDone, setRoundDone] = useState(false);
  const [mastery, setMastery] = useState<MasteryFilter>('all');
  const [category, setCategory] = useState<ErrorCategory | 'all'>('all');
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ErrorEntry | null>(null);
  const [form, setForm] = useState({ wrong: '', correct: '', explanation: '', category: 'naturalness' as ErrorCategory });
  const [formError, setFormError] = useState('');
  const addFormRef = useRef<HTMLInputElement>(null);

  const dueChunks = useMemo(() => getDueChunks({ chunks }), [chunks]);
  const current: Chunk | undefined = queue.length ? chunks.find((chunk) => chunk.id === queue[0]) : undefined;
  const currentSegment = current ? getLanguage(current.language) : null;
  const currentAccent = current
    ? getAccent(current.language, current.language === profile.learningLanguage ? profile.accentId : undefined)
    : null;
  const reviewedToday = progress.activity[dateKey()]?.reviews ?? 0;
  const unmasteredErrors = errors.filter((entry) => !entry.mastered).length;
  const masteredErrors = errors.length - unmasteredErrors;

  const startRound = () => {
    const ids = getDueChunks(useAppStore.getState()).map((chunk) => chunk.id);
    setQueue(ids);
    setInitialCount(ids.length);
    setRevealed(false);
    setCounts({ again: 0, hard: 0, good: 0, easy: 0 });
    setRoundDone(false);
    stopSpeaking();
  };

  useEffect(() => {
    startRound();
    return () => stopSpeaking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (tab !== 'chunks') stopSpeaking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const nextDue = useMemo(
    () =>
      chunks
        .filter((chunk) => new Date(chunk.due).getTime() > Date.now())
        .sort((a, b) => new Date(a.due).getTime() - new Date(b.due).getTime())
        .slice(0, 3),
    [chunks],
  );

  const filteredErrors = useMemo(() => {
    const query = search.trim().toLowerCase();
    return errors.filter((entry) => {
      if (mastery === 'open' && entry.mastered) return false;
      if (mastery === 'mastered' && !entry.mastered) return false;
      if (category !== 'all' && entry.category !== category) return false;
      if (query) {
        const haystack = `${entry.wrong} ${entry.correct} ${entry.explanation} ${entry.explanationEn ?? ''}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [errors, mastery, category, search]);

  const grade = (nextGrade: ReviewGrade) => {
    if (!current || !revealed) return;
    reviewChunk(current.id, nextGrade);
    setCounts((prev) => ({ ...prev, [nextGrade]: prev[nextGrade] + 1 }));
    setRevealed(false);
    setQueue((prev) => prev.slice(1));
    stopSpeaking();
  };

  const skipCurrent = () => {
    if (!current) return;
    setRevealed(false);
    setQueue((prev) => (prev.length > 1 ? [...prev.slice(1), prev[0]] : prev));
    stopSpeaking();
  };

  useEffect(() => {
    if (tab !== 'chunks' || addOpen || deleteTarget) return;
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && target.closest('input, textarea, select, button, a, [contenteditable="true"]')) return;
      if (!queue.length || !current) return;
      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        if (!revealed) setRevealed(true);
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        if (!revealed) setRevealed(true);
        return;
      }
      if (revealed && ['1', '2', '3', '4'].includes(event.key)) {
        event.preventDefault();
        const next = GRADE_META[Number(event.key) - 1]?.grade;
        if (next) grade(next);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, revealed, current?.id, queue.length, addOpen, deleteTarget]);

  const playCurrent = () => {
    if (!current || !currentAccent) return;
    void speakText(current.text, { accent: currentAccent, settings });
  };

  const openAdd = () => {
    setForm({ wrong: '', correct: '', explanation: '', category: 'naturalness' });
    setFormError('');
    setAddOpen(true);
    window.setTimeout(() => addFormRef.current?.focus(), 120);
  };

  const submitError = () => {
    if (!form.wrong.trim() || !form.correct.trim() || !form.explanation.trim()) {
      setFormError(L('请把错句、正确说法和解释都填上。', 'Please fill in the slip, the natural version, and a short explanation.'));
      return;
    }
    addError({
      wrong: form.wrong.trim(),
      correct: form.correct.trim(),
      explanation: form.explanation.trim(),
      category: form.category,
      language: profile.learningLanguage,
      source: L('手动添加', 'Manual note'),
    });
    setAddOpen(false);
    setTab('errors');
    setMastery('all');
    setCategory('all');
    setSearch('');
    pushToast(L('已记入错误语料本。', 'Added to your error notebook.'));
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    removeError(deleteTarget.id);
    setDeleteTarget(null);
    pushToast(L('已删除这条记录。', 'Entry removed.'));
  };

  const exportErrors = () => {
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    downloadJson({ format: 'lingoloom.errors', version: 1, exportedAt: new Date().toISOString(), errors }, `lingoloom-errors-${stamp}.json`);
    pushToast(L('错误语料已导出为 JSON。', 'Error notebook exported as JSON.'));
  };

  const reviewed = initialCount - queue.length;
  const sessionProgress = initialCount ? Math.round((reviewed / initialCount) * 100) : 0;
  const roundHasGrades = Object.values(counts).some((count) => count > 0);

  return (
    <div className="review-page">
      <header className="review-head">
        <div className="review-head__copy">
          <div className="eyebrow">
            <Sparkles size={13} /> {L('REVIEW & REFLECT · 复习与回看', 'REVIEW & REFLECT')}
          </div>
          <h1>
            {L('让说过的话，', 'Make it')} <em className="serif-italic">{L('真正长在嘴里。', 'stick.')}</em>
          </h1>
          <p>
            {L(
              '语块靠一点点重逢记住；错误靠被温柔地看见，才不再重演。花五分钟，把今天的表达收好。',
              'Chunks stick through small reunions; slips fade once they’re seen kindly. Five minutes to gather today’s words.',
            )}
          </p>
        </div>
        <div className="review-head__art" aria-hidden="true">
          <Artwork variant="books" />
          <div className="review-head__quote">
            <span>“</span>
            <p>{L('错误不是扣分，是下一次开口的提示。', 'A mistake isn’t a deduction — it’s a hint for next time.')}</p>
          </div>
        </div>
      </header>

      <div className="review-stats">
        <div className="review-stat">
          <span className="review-stat__icon review-stat__icon--coral"><Layers size={17} /></span>
          <div>
            <span>{L('此刻到期', 'Due now')}</span>
            <strong>{dueChunks.length}<small>{L(' 个语块', ' chunks')}</small></strong>
          </div>
        </div>
        <div className="review-stat">
          <span className="review-stat__icon review-stat__icon--sage"><CheckCircle2 size={17} /></span>
          <div>
            <span>{L('收藏的语块', 'Chunks kept')}</span>
            <strong>{chunks.length}<small>{L(' 条', ' saved')}</small></strong>
          </div>
        </div>
        <div className="review-stat">
          <span className="review-stat__icon review-stat__icon--gold"><AlertCircle size={17} /></span>
          <div>
            <span>{L('待消化的错误', 'Slips to revisit')}</span>
            <strong>{unmasteredErrors}<small> / {errors.length}</small></strong>
          </div>
        </div>
        <div className="review-stat">
          <span className="review-stat__icon review-stat__icon--sky"><BookOpen size={17} /></span>
          <div>
            <span>{L('今天复习过', 'Reviewed today')}</span>
            <strong>{reviewedToday}<small>{L(' 次', ' cards')}</small></strong>
          </div>
        </div>
      </div>

      <div className="review-tabs">
        <div className="review-tabs__inner" role="tablist" aria-label={L('复习内容', 'Review sections')}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'chunks'}
            className={`review-tab ${tab === 'chunks' ? 'review-tab--active' : ''}`}
            onClick={() => setTab('chunks')}
          >
            <Layers size={16} />
            {L('语块复习', 'Chunk review')}
            {dueChunks.length > 0 ? <span className="review-tab__badge">{dueChunks.length}</span> : null}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'errors'}
            className={`review-tab ${tab === 'errors' ? 'review-tab--active' : ''}`}
            onClick={() => setTab('errors')}
          >
            <AlertCircle size={16} />
            {L('错误语料本', 'Error notebook')}
            {unmasteredErrors > 0 ? <span className="review-tab__badge review-tab__badge--gold">{unmasteredErrors}</span> : null}
          </button>
        </div>
        <span className="review-tabs__hint">
          {tab === 'chunks' ? L('空格揭示 · 1–4 评分', 'Space to reveal · 1–4 to grade') : L('把“错过的”变成“会用的”', 'Turn “got it wrong” into “know how to say it”')}
        </span>
      </div>

      {tab === 'chunks' ? (
        <div className="review-layout">
          <section className="review-stage">
            {queue.length > 0 && current ? (
              <div className="review-deck">
                <div className="review-deck__top">
                  <div className="review-deck__count">
                    <span className="eyebrow">{L('今日牌组', "TODAY'S DECK")}</span>
                    <strong>{reviewed + 1} <small>/ {initialCount}</small></strong>
                  </div>
                  <div className="review-deck__progress">
                    <div className="progress progress--green"><div className="progress__bar" style={{ width: `${sessionProgress}%` }} /></div>
                    <span>{sessionProgress}%</span>
                  </div>
                </div>

                <article className={`review-flashcard ${revealed ? 'review-flashcard--revealed' : ''}`}>
                  <div className="review-flashcard__tape" aria-hidden="true" />
                  <div className="review-flashcard__top">
                    <div className="review-flashcard__meta">
                      {currentSegment ? <span className="badge badge--neutral">{currentSegment.badge} · {currentSegment.name[locale]}</span> : null}
                      <span className="badge badge--outline">{current.source}</span>
                    </div>
                    <button type="button" className="icon-btn icon-btn--sm icon-btn--bordered" onClick={playCurrent} aria-label={L('朗读语块', 'Play chunk')}>
                      <Volume2 size={15} />
                    </button>
                  </div>

                  <div className="review-flashcard__body">
                    <div className="review-flashcard__prompt">
                      {revealed ? L('它的意思与用法', 'What it means & how it’s used') : L('先在心里想一想：它是什么意思？你会怎么用？', 'First, in your head: what does it mean? How would you use it?')}
                    </div>
                    <p className="review-flashcard__text">{current.text}</p>

                    {revealed ? (
                      <div className="review-flashcard__answer">
                        <p className="review-flashcard__meaning">
                          {locale === 'en' && current.meaningEn ? current.meaningEn : current.meaning}
                        </p>
                        {current.example ? (
                          <p className="review-flashcard__example">
                            <span>{L('例句', 'Example')}</span>
                            {current.example}
                          </p>
                        ) : null}
                        <div className="review-flashcard__origin">
                          <span className="dot" />
                          {current.reps > 0
                            ? L(`已复习 ${current.reps} 次 · 上次间隔 ${current.intervalDays || 1} 天`, `Reviewed ${current.reps}× · last interval ${current.intervalDays || 1}d`)
                            : L('新收藏的语块，第一次见面', 'Newly saved — first meeting')}
                        </div>
                      </div>
                    ) : (
                      <div className="review-flashcard__cover">
                        <span className="review-flashcard__cover-line" />
                        <p>{L('别急着看答案。先让它在嘴里过一遍。', 'Don’t peek. Let it roll around your mouth first.')}</p>
                        <span className="review-flashcard__cover-line" />
                      </div>
                    )}
                  </div>

                  <div className="review-flashcard__actions">
                    {!revealed ? (
                      <>
                        <button type="button" className="btn btn--primary btn--lg review-reveal" onClick={() => setRevealed(true)}>
                          {L('看答案', 'Reveal')} <span className="kbd">Space</span>
                        </button>
                        <button type="button" className="btn btn--ghost btn--sm" onClick={skipCurrent} title={L('把它放到队尾', 'Move to the end of the deck')}>
                          <RotateCcw size={13} /> {L('等一下再看', 'Later')}
                        </button>
                      </>
                    ) : (
                      <div className="review-grades">
                        {GRADE_META.map((item) => (
                          <button
                            key={item.grade}
                            type="button"
                            className={`review-grade review-grade--${item.grade}`}
                            onClick={() => grade(item.grade)}
                          >
                            <span className="review-grade__key">{item.key}</span>
                            <span className="review-grade__label">{locale === 'zh' ? item.zh : item.en}</span>
                            <span className="review-grade__interval">{intervalPreview(current, item.grade)}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </article>

                <div className="review-tip">
                  <Sparkles size={13} />
                  <span>
                    {L(
                      '评分没有对错：越诚实，复习安排越贴合你。记不住就放心点“重来”。',
                      'There’s no wrong grade — the more honest you are, the better the schedule fits you. “Again” is always allowed.',
                    )}
                  </span>
                </div>
              </div>
            ) : (
              <div className="review-done card">
                <div className="review-done__burst" aria-hidden="true">
                  <span>✦</span><span>✧</span><span>✦</span>
                </div>
                <div className="review-done__ring">
                  <CheckCircle2 size={34} />
                </div>
                <div className="eyebrow">{roundHasGrades ? L('ROUND COMPLETE · 这一轮结束', 'ROUND COMPLETE') : L('ALL CLEAR · 今天清空', 'ALL CLEAR')}</div>
                <h2>
                  {roundHasGrades
                    ? L('今天的语块，都稳稳接住了。', 'Today’s chunks are resting in your memory.')
                    : L('现在没有到期的语块。', 'Nothing due right now.')}
                </h2>
                <p>
                  {roundHasGrades
                    ? L(
                        `这一轮你过了 ${reviewed} 张卡：${counts.good + counts.easy} 张很稳，${counts.hard} 张还要再见，${counts.again} 张过 10 分钟再回来。`,
                        `You went through ${reviewed} cards: ${counts.good + counts.easy} felt solid, ${counts.hard} need another look, and ${counts.again} will come back in 10 minutes.`,
                      )
                    : L('去对话或翻译台收集一些新语块，它们会自动安排到这里。', 'Collect some new chunks from a roleplay or the translation desk — they’ll be scheduled here automatically.')}
                </p>
                {roundHasGrades ? (
                  <div className="review-done__counts">
                    <span><i className="review-done__dot review-done__dot--again" />{L('重来', 'Again')} {counts.again}</span>
                    <span><i className="review-done__dot review-done__dot--hard" />{L('困难', 'Hard')} {counts.hard}</span>
                    <span><i className="review-done__dot review-done__dot--good" />{L('不错', 'Good')} {counts.good}</span>
                    <span><i className="review-done__dot review-done__dot--easy" />{L('简单', 'Easy')} {counts.easy}</span>
                  </div>
                ) : null}
                <div className="review-done__actions">
                  {dueChunks.length > 0 ? (
                    <button type="button" className="btn btn--secondary" onClick={startRound}>
                      <RotateCcw size={14} /> {L('再来一轮', 'Start another round')}
                    </button>
                  ) : null}
                  <Link to="/talk" className="btn btn--primary">
                    {L('去聊一场', 'Start a roleplay')} <ArrowRight size={15} className="btn__arrow" />
                  </Link>
                  <Link to="/library" className="btn btn--ghost">
                    {L('听篇内容', 'Listen to a piece')}
                  </Link>
                </div>
              </div>
            )}
          </section>

          <aside className="review-side">
            <section className="review-side__card card">
              <div className="recap-side-label eyebrow">{L('这一轮', 'THIS ROUND')}</div>
              <div className="review-side__ringrow">
                <ProgressRing value={sessionProgress} size={62} stroke={5} color="var(--forest-3)">
                  <span className="review-side__ringnum">{sessionProgress}%</span>
                </ProgressRing>
                <div>
                  <strong>{reviewed} / {initialCount || 0}</strong>
                  <span>{L('张卡片已复习', 'cards reviewed')}</span>
                </div>
              </div>
              <div className="review-side__mini">
                <span>{L('今天已复习', 'Reviewed today')}</span>
                <strong>{reviewedToday}</strong>
              </div>
              <div className="review-side__mini">
                <span>{L('语块本总数', 'In your notebook')}</span>
                <strong>{chunks.length}</strong>
              </div>
            </section>

            <section className="review-side__card card">
              <div className="recap-side-label eyebrow">{L('接下来到期', 'UP NEXT')}</div>
              {nextDue.length ? (
                <ul className="review-upnext">
                  {nextDue.map((chunk) => (
                    <li key={chunk.id}>
                      <span className="review-upnext__dot" />
                      <div>
                        <strong>{chunk.text}</strong>
                        <span>{formatRelativeDue(chunk.due, locale)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="review-side__empty">{L('未来没有排队中的语块。', 'Nothing queued up ahead.')}</p>
              )}
              {chunks.length > 0 ? (
                <div className="review-side__allcount">
                  {L('共', '')} {chunks.length} {L('个语块在册', 'chunks in total')}
                </div>
              ) : null}
            </section>

            <section className="review-side__card review-side__card--ink card card--ink">
              <Sparkles size={17} />
              <p className="review-side__quote">
                {L('「记住一个语块，不是背下来，是在下一次需要它的时候，它自己来了。」', '“A chunk is learned when it shows up on its own, right when you need it.”')}
              </p>
              <Link to="/talk" className="review-side__link">
                {L('去用一用', 'Put it to use')} <ArrowRight size={13} />
              </Link>
            </section>
          </aside>
        </div>
      ) : (
        <section className="review-errors">
          <div className="review-errors__toolbar">
            <div className="review-errors__filters">
              <div className="segmented" role="group" aria-label={L('掌握状态', 'Mastery filter')}>
                {(
                  [
                    ['all', L('全部', 'All')],
                    ['open', L('待消化', 'To revisit')],
                    ['mastered', L('已掌握', 'Mastered')],
                  ] as Array<[MasteryFilter, string]>
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={`segmented__btn ${mastery === value ? 'segmented__btn--active' : ''}`}
                    onClick={() => setMastery(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="review-errors__search input-group">
                <span className="input-group__icon"><Search size={15} /></span>
                <input
                  className="input"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={L('搜错句、正确说法或解释…', 'Search slips, fixes or notes…')}
                  aria-label={L('搜索错误语料', 'Search error notebook')}
                />
              </div>
            </div>
            <div className="review-errors__actions">
              <button type="button" className="btn btn--ghost btn--sm" onClick={exportErrors} disabled={!errors.length}>
                <Download size={14} /> {L('导出', 'Export')}
              </button>
              <button type="button" className="btn btn--primary btn--sm" onClick={openAdd}>
                <Plus size={15} /> {L('添加一条', 'Add a slip')}
              </button>
            </div>
          </div>

          <div className="review-cats" role="group" aria-label={L('按类别筛选', 'Filter by category')}>
            <button
              type="button"
              className={`chip chip--sm ${category === 'all' ? 'chip--active' : ''}`}
              aria-pressed={category === 'all'}
              onClick={() => setCategory('all')}
            >
              {L('全部类别', 'All types')} <span className="review-cats__count">{errors.length}</span>
            </button>
            {ERROR_CATEGORIES.map((item) => {
              const count = errors.filter((entry) => entry.category === item.id).length;
              if (!count) return null;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`chip chip--sm ${category === item.id ? 'chip--active' : ''}`}
                  aria-pressed={category === item.id}
                  onClick={() => setCategory(item.id)}
                >
                  <span className="review-cats__dot" style={{ background: item.color }} />
                  {item.label[locale]} <span className="review-cats__count">{count}</span>
                </button>
              );
            })}
          </div>

          {filteredErrors.length ? (
            <div className="review-error-list">
              {filteredErrors.map((entry) => {
                const cat = ERROR_CATEGORY_MAP[entry.category];
                const explanation = locale === 'en' && entry.explanationEn ? entry.explanationEn : entry.explanation;
                return (
                  <article key={entry.id} className={`review-error card ${entry.mastered ? 'review-error--mastered' : ''}`}>
                    <div className="review-error__rail" style={{ background: cat?.color ?? 'var(--accent)' }} />
                    <div className="review-error__body">
                      <div className="review-error__meta">
                        <span className="badge badge--neutral" style={{ color: cat?.color }}>
                          <span className="dot" style={{ background: cat?.color }} />
                          {cat?.label[locale] ?? entry.category}
                        </span>
                        <span className="review-error__source">{entry.source}</span>
                        <span className="review-error__date">{formatMonthDay(locale, entry.createdAt)}</span>
                        {entry.occurrences > 1 ? (
                          <span className="review-error__times">×{entry.occurrences} {L('次遇到', 'seen')}</span>
                        ) : null}
                        <span className="review-error__spacer" />
                        <button
                          type="button"
                          className={`review-error__master ${entry.mastered ? 'review-error__master--on' : ''}`}
                          onClick={() => toggleErrorMastered(entry.id)}
                          aria-pressed={entry.mastered}
                        >
                          {entry.mastered ? <CheckCircle2 size={15} /> : <Circle size={15} />}
                          {entry.mastered ? L('已掌握', 'Mastered') : L('标记已掌握', 'Mark mastered')}
                        </button>
                        <button type="button" className="icon-btn icon-btn--sm" onClick={() => setDeleteTarget(entry)} aria-label={L('删除这条错误', 'Delete this entry')}>
                          <Trash2 size={14} />
                        </button>
                      </div>

                      <div className="review-error__sentences">
                        <div className="review-error__wrongrow">
                          <span className="review-error__tag">{L('当时说', 'You said')}</span>
                          <p>{entry.wrong}</p>
                        </div>
                        <div className="review-error__arrow" aria-hidden="true">→</div>
                        <div className="review-error__correctrow">
                          <span className="review-error__tag">{L('更自然', 'More natural')}</span>
                          <p>{entry.correct}</p>
                        </div>
                      </div>
                      <p className="review-error__explain">{explanation}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="card">
              <EmptyState
                icon={<Search size={22} />}
                title={errors.length ? L('没有符合条件的记录。', 'No entries match those filters.') : L('错题本还是空的。', 'Your error notebook is empty.')}
                description={
                  errors.length
                    ? L('换一个关键词或类别试试，或者把筛选恢复为“全部”。', 'Try another keyword or category, or reset the filters to “All”.')
                    : L('在对话里，教练会把你不够自然的表达自动收进来；也可以手动记下一条。', 'During roleplay, your coach files less natural phrasing here automatically — or add one yourself.')}
                action={
                  errors.length ? (
                    <button type="button" className="btn btn--secondary btn--sm" onClick={() => { setMastery('all'); setCategory('all'); setSearch(''); }}>
                      {L('清除筛选', 'Clear filters')}
                    </button>
                  ) : (
                    <div className="row wrap" style={{ justifyContent: 'center' }}>
                      <Link to="/talk" className="btn btn--primary btn--sm">{L('去聊一场', 'Start a roleplay')}</Link>
                      <button type="button" className="btn btn--secondary btn--sm" onClick={openAdd}><Plus size={14} /> {L('手动添加', 'Add manually')}</button>
                    </div>
                  )
                }
              />
            </div>
          )}

          {errors.length > 0 ? (
            <div className="review-errors__foot">
              <span><CheckCircle2 size={13} /> {L(`已掌握 ${masteredErrors} 条`, `${masteredErrors} mastered`)}</span>
              <span><Circle size={13} /> {L(`待消化 ${unmasteredErrors} 条`, `${unmasteredErrors} to revisit`)}</span>
              <span className="review-errors__foot-note">{L('已掌握的内容仍会保留，只是不会再打扰你。', 'Mastered notes stay put — they just stop nudging you.')}</span>
            </div>
          ) : null}
        </section>
      )}

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={L('记下一条错题', 'Add a slip')}
        eyebrow={L('ERROR NOTEBOOK · 错误语料本', 'ERROR NOTEBOOK')}
        footer={
          <>
            <button type="button" className="btn btn--ghost" onClick={() => setAddOpen(false)}>{L('取消', 'Cancel')}</button>
            <button type="button" className="btn btn--primary" onClick={submitError}>{L('收进语料本', 'Save to notebook')}</button>
          </>
        }
      >
        <div className="review-form">
          <div className="field">
            <label className="field__label" htmlFor="err-wrong">{L('当时说成的句子', 'What you said')}</label>
            <textarea id="err-wrong" ref={undefined} className="textarea" rows={2} value={form.wrong} onChange={(event) => setForm({ ...form, wrong: event.target.value })} placeholder={L('例如：I want order a flat white.', 'e.g. I want order a flat white.')} />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="err-correct">{L('更自然的说法', 'A more natural way')}</label>
            <textarea id="err-correct" className="textarea" rows={2} value={form.correct} onChange={(event) => setForm({ ...form, correct: event.target.value })} placeholder={L('例如：I’d like to order a flat white.', 'e.g. I’d like to order a flat white.')} />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="err-explain">{L('为什么 / 怎么记', 'Why / how to remember')}</label>
            <textarea id="err-explain" className="textarea" rows={2} value={form.explanation} onChange={(event) => setForm({ ...form, explanation: event.target.value })} placeholder={L('用自己的话说一遍，比抄定义更有用。', 'In your own words — that beats copying a definition.')} />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="err-cat">{L('类型', 'Type')}</label>
            <select id="err-cat" className="select" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value as ErrorCategory })}>
              {ERROR_CATEGORIES.map((item) => (
                <option key={item.id} value={item.id}>{item.label[locale]}</option>
              ))}
            </select>
          </div>
          {formError ? <p className="review-form__error"><AlertCircle size={14} /> {formError}</p> : null}
        </div>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={L('删除这条记录？', 'Delete this entry?')}
        footer={
          <>
            <button type="button" className="btn btn--ghost" onClick={() => setDeleteTarget(null)}>{L('留着', 'Keep it')}</button>
            <button type="button" className="btn btn--danger" onClick={confirmDelete}><Trash2 size={14} /> {L('删除', 'Delete')}</button>
          </>
        }
      >
        <p style={{ color: 'var(--muted)', fontSize: 13, lineHeight: 1.65 }}>
          {L('删除后无法恢复。它已经带给你的提醒，会留在你的表达里。', 'This can’t be undone. The lesson it taught will stay with you.')}
        </p>
        {deleteTarget ? (
          <div className="review-delete-preview">
            <span>{deleteTarget.wrong}</span>
            <ArrowRight size={13} />
            <strong>{deleteTarget.correct}</strong>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
