import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  Flame,
  Headphones,
  Languages,
  Layers,
  Play,
  Quote,
  Sparkles,
  Target,
  Volume2,
} from 'lucide-react';
import { Artwork } from '../components/Artwork';
import { Avatar, ProgressRing, Waveform } from '../components/ui';
import { useAppStore, getDueChunks } from '../store';
import { allLessons, allScenarios, freeTalkScenario, PHRASEBOOK } from '../data/content';
import { EMOTION_MAP, LESSON_TYPE_MAP, LEVEL_LABELS, SCENARIO_CATEGORY_LABELS, TOPIC_MAP } from '../data/catalog';
import { getAccent, getLanguage } from '../data/languages';
import {
  computeStreak,
  dateKey,
  formatLongDate,
  greeting,
  isActive,
  weekActivity,
  weekMinutes,
} from '../lib/date';
import { speakText, stopSpeaking } from '../lib/audio';
import { useUiCopy } from '../lib/ui';

export default function HomePage() {
  const { locale, L } = useUiCopy();
  const profile = useAppStore((state) => state.profile);
  const progress = useAppStore((state) => state.progress);
  const chunks = useAppStore((state) => state.chunks);
  const errors = useAppStore((state) => state.errors);
  const settings = useAppStore((state) => state.settings);
  const customContent = useAppStore((state) => state.customContent);
  const addChunk = useAppStore((state) => state.addChunk);
  const pushToast = useAppStore((state) => state.pushToast);

  const language = getLanguage(profile.learningLanguage);
  const accent = getAccent(profile.learningLanguage, profile.accentId);
  const lessons = useMemo(
    () => allLessons(customContent).filter((lesson) => lesson.language === profile.learningLanguage),
    [customContent, profile.learningLanguage],
  );
  const scenarios = useMemo(
    () => allScenarios(customContent).filter((scenario) => scenario.language === profile.learningLanguage),
    [customContent, profile.learningLanguage],
  );
  const dueChunks = useMemo(() => getDueChunks({ chunks }), [chunks]);
  const streak = useMemo(() => computeStreak(progress), [progress]);
  const today = progress.activity[dateKey()] ?? { minutes: 0, chats: 0, reviews: 0, lessons: 0 };
  const week = useMemo(() => weekActivity(progress, locale), [progress, locale]);
  const weekTotal = useMemo(() => weekMinutes(progress), [progress]);
  const activeDays = week.filter((day) => day.minutes > 0).length;
  const masteredErrors = errors.filter((entry) => entry.mastered).length;

  const recommendedScenario =
    scenarios[0] ?? freeTalkScenario(profile.learningLanguage, profile.accentId, profile.level);
  const emotion = EMOTION_MAP[recommendedScenario.defaultEmotion] ?? EMOTION_MAP.warm;
  const scenarioAccent = getAccent(profile.learningLanguage, recommendedScenario.accentId);

  const inProgress = lessons.find((lesson) => {
    const entry = progress.lessonProgress[lesson.id];
    return entry && !progress.completedLessonIds.includes(lesson.id) && entry.segment < lesson.segments.length;
  });
  const continueLesson = inProgress ?? lessons.find((lesson) => !progress.completedLessonIds.includes(lesson.id)) ?? lessons[0];
  const continueEntry = continueLesson ? progress.lessonProgress[continueLesson.id] : undefined;
  const continuePercent = continueLesson
    ? continueEntry
      ? Math.min(100, Math.round((continueEntry.segment / Math.max(1, continueLesson.segments.length)) * 100))
      : 0
    : 0;
  const continueType = continueLesson ? LESSON_TYPE_MAP[continueLesson.type] : undefined;

  const discover = useMemo(() => {
    const pool = lessons.filter((lesson) => lesson.id !== continueLesson?.id);
    const picked: typeof pool = [];
    const seenTypes = new Set<string>();
    for (const lesson of pool) {
      if (!seenTypes.has(lesson.type)) {
        picked.push(lesson);
        seenTypes.add(lesson.type);
      }
      if (picked.length === 3) break;
    }
    if (picked.length < 3) {
      for (const lesson of pool) {
        if (!picked.some((item) => item.id === lesson.id)) picked.push(lesson);
        if (picked.length === 3) break;
      }
    }
    return picked;
  }, [lessons, continueLesson?.id]);

  const phraseChunk = dueChunks[0] ?? chunks[0];
  const phrase = phraseChunk
    ? {
        text: phraseChunk.text,
        meaning: locale === 'en' && phraseChunk.meaningEn ? phraseChunk.meaningEn : phraseChunk.meaning,
        example: phraseChunk.example,
        language: phraseChunk.language,
        source: phraseChunk.source,
        isChunk: true,
      }
    : (() => {
        const fallback =
          PHRASEBOOK.find((entry) => entry.language === profile.learningLanguage) ?? PHRASEBOOK[0];
        return fallback
          ? {
              text: fallback.text,
              meaning: locale === 'en' ? fallback.translations.en : fallback.translations.zh,
              example: fallback.context?.[locale],
              language: fallback.language,
              source: L('离线短语库', 'Offline phrasebook'),
              isChunk: false,
            }
          : null;
      })();
  const phraseAccent = phrase
    ? getAccent(phrase.language, phrase.language === profile.learningLanguage ? profile.accentId : undefined)
    : accent;

  const planItems = [
    {
      key: 'talk',
      done: today.chats > 0,
      title: L('开口聊 5 分钟', 'Speak for five minutes'),
      detail: today.chats > 0 ? L('今天已经开过口了', 'You already opened your mouth today') : L(`${recommendedScenario.persona.name} 在等你`, `${recommendedScenario.persona.name} is waiting`),
      to: '/talk',
      icon: Headphones,
    },
    {
      key: 'review',
      done: dueChunks.length === 0,
      title: L('复习到期语块', 'Review due chunks'),
      detail:
        dueChunks.length > 0
          ? L(`${dueChunks.length} 个语块正等着你`, `${dueChunks.length} chunks are waiting`)
          : L('今天的语块都稳稳接住了', 'All caught up for today'),
      to: '/review',
      icon: Layers,
    },
    {
      key: 'lesson',
      done: today.lessons > 0,
      title: L('听/读一篇 i+1 内容', 'Listen to one i+1 piece'),
      detail: continueLesson
        ? L(`继续《${continueLesson.title}》`, `Continue “${continueLesson.title}”`)
        : L('去内容库挑一篇', 'Pick a story from the library'),
      to: continueLesson ? `/library/${continueLesson.id}` : '/library',
      icon: BookOpen,
    },
  ];
  const doneCount = planItems.filter((item) => item.done).length;
  const planPercent = Math.round((doneCount / planItems.length) * 100);
  const maxWeek = Math.max(1, ...week.map((day) => day.minutes));
  const greetingText = greeting(locale);
  const activeWeekDays = week.filter((day) => isActive(progress.activity[day.key])).length;

  useEffect(() => () => stopSpeaking(), []);

  const playPhrase = () => {
    if (!phrase) return;
    void speakText(phrase.text, { accent: phraseAccent, settings });
  };

  const savePhrase = () => {
    if (!phrase) return;
    addChunk({
      text: phrase.text,
      meaning: phrase.meaning,
      language: phrase.language,
      source: phrase.source,
      sourceId: 'home-word-of-day',
      tags: ['daily'],
    });
    pushToast(L('已收藏到语块本，稍后一起复习。', 'Saved to your chunk notebook — review it soon.'));
  };

  return (
    <div className="home">
      <header className="home-head">
        <div className="home-head__copy">
          <div className="eyebrow">
            <Sparkles size={13} />
            {L('今天 · ', 'TODAY · ')}
            {formatLongDate(locale)}
          </div>
          <h1 className="home-greeting">
            {greetingText}
            {locale === 'zh' ? '，' : ', '}
            <em className="serif-italic">{profile.name}</em>
            {locale === 'zh' ? '。' : '.'}
          </h1>
          <p className="home-sub">
            {L(
              '今天也来一点真正用得上的练习。不必完美，开口就好。',
              'A little practice that actually sticks. No perfect answers required — just open your mouth.',
            )}
          </p>
        </div>
        <div className="home-head__links">
          <Link to="/translate" className="home-quick-link">
            <Languages size={15} />
            {L('翻译台', 'Translate')}
            <ArrowUpRight size={13} />
          </Link>
          <Link to="/offline" className="home-quick-link">
            <Download size={15} />
            {L('离线包', 'Offline packs')}
            <ArrowUpRight size={13} />
          </Link>
        </div>
      </header>

      <section className="home-hero-wrap" aria-label={L('今日情境', "Today's scene")}>
        <article className="home-hero">
          <div className="home-hero__orb" aria-hidden="true" />
          <div className="home-hero__ring" aria-hidden="true" />
          <div className="home-hero__content">
            <div className="home-hero__eyebrow">
              <span className="home-live-dot" />
              {L('今日情境 · TODAY’S SCENE', 'TODAY’S SCENE')}
            </div>
            <h2 className="home-hero__title">
              {recommendedScenario.title[locale]}
            </h2>
            <p className="home-hero__desc">{recommendedScenario.description[locale]}</p>
            <div className="home-hero__chips">
              <span className="home-glass">
                {scenarioAccent.label[locale]}
              </span>
              <span className="home-glass">
                {emotion.emoji} {emotion.label[locale]}
              </span>
              <span className="home-glass">{LEVEL_LABELS[recommendedScenario.level][locale]}</span>
              <span className="home-glass">
                {SCENARIO_CATEGORY_LABELS[recommendedScenario.category]?.[locale]}
              </span>
            </div>
            <div className="home-hero__actions">
              <Link to="/talk" className="btn btn--on-dark btn--lg">
                <Play size={15} fill="currentColor" />
                {L('开始这场对话', 'Start this roleplay')}
                <ArrowRight size={16} className="btn__arrow" />
              </Link>
              <Link to="/talk" className="btn btn--outline-light btn--lg">
                {L('看看所有场景', 'Browse all scenes')}
              </Link>
            </div>
            <div className="home-hero__persona">
              <Avatar
                name={recommendedScenario.persona.name}
                avatar={recommendedScenario.persona.avatar}
                size="md"
                tone="gold"
              />
              <div className="home-hero__persona-copy">
                <strong>
                  {recommendedScenario.persona.name}
                  <span className="home-hero__persona-sep">·</span>
                  <span>{recommendedScenario.persona.role[locale]}</span>
                </strong>
                <span>{recommendedScenario.persona.bio[locale]}</span>
              </div>
              <span className="home-hero__voice">
                <Waveform bars={4} />
                {L('母语者在线', 'Native voice')}
              </span>
            </div>
          </div>

          <div className="home-hero__art">
            <div className="home-hero__art-frame">
              <Artwork variant={recommendedScenario.art} />
            </div>
            <div className="home-hero__float home-hero__float--top">
              <span className="home-float-label">{L('场景任务', 'MISSION')}</span>
              <strong>
                {recommendedScenario.tasks.length || 3} {L('个小目标', 'tiny goals')}
              </strong>
            </div>
            <div className="home-hero__float home-hero__float--bottom">
              <Target size={15} />
              <span>
                {recommendedScenario.minutes} {L('分钟', 'min')} · {L('像本地人一样开口', 'talk like a local')}
              </span>
            </div>
          </div>
        </article>

        <aside className="home-plan card">
          <div className="home-plan__head">
            <div>
              <div className="eyebrow">{L('今日计划', "TODAY'S PLAN")}</div>
              <h3>{L('三件小事，刚刚好。', 'Three small things.')}</h3>
            </div>
            <ProgressRing value={planPercent} size={58} stroke={5} color="var(--accent)">
              <span className="home-plan__ring-num">
                {doneCount}
                <small>/{planItems.length}</small>
              </span>
            </ProgressRing>
          </div>
          <p className="home-plan__lead">
            {L('不用把今天塞满。完成这三件，就已经在往前走了。', 'No need to fill every hour. Finish these three and you’ve moved forward.')}
          </p>
          <div className="home-plan__list">
            {planItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.key} to={item.to} className={`home-task ${item.done ? 'home-task--done' : ''}`}>
                  <span className="home-task__check" aria-hidden="true">
                    {item.done ? <CheckCircle2 size={19} /> : <Circle size={19} />}
                  </span>
                  <span className="home-task__icon" aria-hidden="true">
                    <Icon size={15} />
                  </span>
                  <span className="home-task__copy">
                    <strong>{item.title}</strong>
                    <span>{item.detail}</span>
                  </span>
                  <ArrowUpRight size={15} className="home-task__arrow" />
                </Link>
              );
            })}
          </div>
          <div className="home-plan__foot">
            <span>
              {L('每日目标', 'Daily goal')} · {profile.dailyGoalMin} {L('分钟', 'min')}
            </span>
            <span>
              {today.minutes} {L('分钟已完成', 'min done')}
            </span>
          </div>
        </aside>
      </section>

      <section className="home-stats" aria-label={L('学习概览', 'Learning overview')}>
        <div className="home-stat">
          <span className="home-stat__icon home-stat__icon--gold">
            <Flame size={18} />
          </span>
          <div>
            <span className="home-stat__label">{L('连续学习', 'Current streak')}</span>
            <div className="home-stat__value">
              {streak}
              <small>{L('天', 'days')}</small>
            </div>
            <span className="home-stat__hint">{L(`本周已学习 ${activeWeekDays} 天`, `${activeWeekDays} active days this week`)}</span>
          </div>
        </div>
        <div className="home-stat">
          <span className="home-stat__icon home-stat__icon--sage">
            <Clock size={18} />
          </span>
          <div>
            <span className="home-stat__label">{L('本周投入', 'This week')}</span>
            <div className="home-stat__value">
              {weekTotal}
              <small>{L('分钟', 'min')}</small>
            </div>
            <span className="home-stat__hint">{L(`今天 ${today.minutes} 分钟`, `${today.minutes} min today`)}</span>
          </div>
        </div>
        <div className="home-stat">
          <span className="home-stat__icon home-stat__icon--coral">
            <Layers size={18} />
          </span>
          <div>
            <span className="home-stat__label">{L('语块收藏', 'Chunk collection')}</span>
            <div className="home-stat__value">
              {chunks.length}
              <small>{L('条', 'chunks')}</small>
            </div>
            <span className="home-stat__hint">
              {dueChunks.length > 0 ? L(`${dueChunks.length} 条今天到期`, `${dueChunks.length} due today`) : L('今天都复习完了', 'All reviewed today')}
            </span>
          </div>
        </div>
        <div className="home-stat">
          <span className="home-stat__icon home-stat__icon--sky">
            <CheckCircle2 size={18} />
          </span>
          <div>
            <span className="home-stat__label">{L('已修正表达', 'Errors mastered')}</span>
            <div className="home-stat__value">
              {masteredErrors}
              <small>/ {errors.length}</small>
            </div>
            <span className="home-stat__hint">{L('把错误变成自己的语料', 'Turn slips into material')}</span>
          </div>
        </div>
      </section>

      <section className="home-section">
        <div className="section-head">
          <div>
            <div className="eyebrow">{L('接着上次', 'PICK UP THE THREAD')}</div>
            <h2>
              {L('从上次停下的', 'Pick up where you')}{' '}
              <em className="serif-italic">{L('地方继续', 'left off')}</em>.
            </h2>
          </div>
          <Link to="/library" className="home-text-link">
            {L('全部内容', 'All lessons')} <ArrowRight size={14} />
          </Link>
        </div>

        <div className="home-continue-grid">
          {continueLesson ? (
            <article className="home-continue card">
              <div className="home-continue__copy">
                <div className="home-continue__badges">
                  <span className="badge badge--coral">
                    {continueType?.label[locale]}
                  </span>
                  <span className="badge badge--neutral">{LEVEL_LABELS[continueLesson.level][locale]}</span>
                  <span className="badge badge--neutral">
                    {continueLesson.durationMin} {L('分钟', 'min')}
                  </span>
                </div>
                <h3>{continueLesson.title}</h3>
                <p>{continueLesson.subtitle[locale]}</p>
                <div className="home-continue__topics">
                  {continueLesson.topics.slice(0, 2).map((topic) => (
                    <span key={topic} className="home-topic">
                      #{TOPIC_MAP[topic]?.label[locale] ?? topic}
                    </span>
                  ))}
                </div>
                <div className="home-continue__progress">
                  <div className="progress progress--green">
                    <div className="progress__bar" style={{ width: `${continuePercent}%` }} />
                  </div>
                  <span>{continuePercent}%</span>
                </div>
                <Link to={`/library/${continueLesson.id}`} className="btn btn--primary">
                  {continuePercent > 0 ? L('接着听/读', 'Continue listening') : L('打开这一篇', 'Open this lesson')}
                  <ArrowRight size={15} className="btn__arrow" />
                </Link>
              </div>
              <Link to={`/library/${continueLesson.id}`} className="home-continue__art" aria-label={continueLesson.title}>
                <Artwork variant={continueLesson.art} />
                <span className="home-continue__art-label">
                  <Headphones size={14} />
                  {L('i+1 内容', 'i+1 piece')}
                </span>
              </Link>
            </article>
          ) : (
            <article className="home-continue card home-continue--empty">
              <div className="home-continue__copy">
                <div className="eyebrow">{L('自由对话', 'FREE TALK')}</div>
                <h3>{L('今天没有固定内容，也可以。', 'No set piece today — that’s fine.')}</h3>
                <p>{L('去和一位母语者随便聊聊，或者先到内容库挑一篇短的。', 'Chat with a native speaker about anything, or pick a short piece from the library.')}</p>
                <Link to="/talk" className="btn btn--primary">
                  {L('开始自由对话', 'Start a free talk')} <ArrowRight size={15} />
                </Link>
              </div>
            </article>
          )}

          <aside className="home-due card">
            <div className="home-due__top">
              <div>
                <div className="eyebrow">{L('到期复习', 'DUE FOR REVIEW')}</div>
                <h3>
                  {dueChunks.length > 0 ? (
                    <>
                      {L('有', 'A few')} <em className="serif-italic">{dueChunks.length}</em> {L('个语块在等你。', 'words are waiting.')}
                    </>
                  ) : (
                    L('今天的语块，都接住了。', 'All caught up today.')
                  )}
                </h3>
              </div>
              <ProgressRing
                value={chunks.length ? Math.round(((chunks.length - dueChunks.length) / chunks.length) * 100) : 0}
                size={56}
                stroke={5}
                color="var(--forest-3)"
                track="var(--surface-3)"
                label={L('语块掌握进度', 'Chunk mastery')}
              >
                <Layers size={18} style={{ color: 'var(--forest-3)' }} />
              </ProgressRing>
            </div>
            {dueChunks.length > 0 ? (
              <ul className="home-due__list">
                {dueChunks.slice(0, 2).map((chunk) => (
                  <li key={chunk.id} className="home-due__item">
                    <span className="home-due__dot" />
                    <div>
                      <strong>{chunk.text}</strong>
                      <span>{locale === 'en' && chunk.meaningEn ? chunk.meaningEn : chunk.meaning}</span>
                    </div>
                  </li>
                ))}
                {dueChunks.length > 2 ? (
                  <li className="home-due__more">
                    + {dueChunks.length - 2} {L('更多', 'more')}
                  </li>
                ) : null}
              </ul>
            ) : (
              <p className="home-due__empty">
                {L('给自己倒杯水，或者去内容库发现一篇新的。', 'Pour yourself some water, or go find something new in the library.')}
              </p>
            )}
            <Link to="/review" className="btn btn--secondary btn--block">
              {dueChunks.length > 0 ? L('去复习', 'Review now') : L('打开复习本', 'Open review')}
              <ArrowRight size={15} />
            </Link>
          </aside>
        </div>
      </section>

      {discover.length > 0 ? (
        <section className="home-section">
          <div className="section-head">
            <div>
              <div className="eyebrow">{L('来自内容库', 'FROM THE LIBRARY')}</div>
              <h2>
                {L('今天想听点', 'What sounds good')}{' '}
                <em className="serif-italic">{L('什么？', 'today?')}</em>
              </h2>
            </div>
            <Link to="/library" className="home-text-link">
              {L('按等级和主题浏览', 'Browse by level & topic')} <ArrowRight size={14} />
            </Link>
          </div>
          <div className="home-library-grid">
            {discover.map((lesson, index) => {
              const type = LESSON_TYPE_MAP[lesson.type];
              return (
                <Link key={lesson.id} to={`/library/${lesson.id}`} className={`home-lesson ${index === 0 ? 'home-lesson--wide' : ''}`}>
                  <div className="home-lesson__art">
                    <Artwork variant={lesson.art} />
                    <span className="badge badge--dark home-lesson__type">{type.short[locale]}</span>
                    <span className="badge badge--neutral home-lesson__level">{lesson.level}</span>
                  </div>
                  <div className="home-lesson__body">
                    <div className="home-lesson__meta">
                      <span>{lesson.durationMin} {L('分钟', 'min')}</span>
                      <span className="home-lesson__dot" />
                      <span>{lesson.topics[0] ? TOPIC_MAP[lesson.topics[0]]?.label[locale] : ''}</span>
                    </div>
                    <h3>{lesson.title}</h3>
                    <p>{lesson.subtitle[locale]}</p>
                    <span className="home-lesson__cta">
                      {L('去看看', 'Take a look')} <ArrowUpRight size={14} />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="home-bottom-grid">
        <article className="home-phrase card">
          <div className="home-phrase__top">
            <div className="eyebrow eyebrow--accent">
              <Quote size={13} />
              {L('今天偷一句', 'A PHRASE TO STEAL')}
            </div>
            <span className="home-phrase__source">{phrase?.source ?? L('每日语块', 'Daily chunk')}</span>
          </div>
          {phrase ? (
            <>
              <p className="home-phrase__text">“{phrase.text}”</p>
              <p className="home-phrase__meaning">{phrase.meaning}</p>
              {phrase.example ? <p className="home-phrase__example">{phrase.example}</p> : null}
              <div className="home-phrase__actions">
                <button type="button" className="btn btn--secondary btn--sm" onClick={playPhrase} aria-label={L('朗读这个语块', 'Play this phrase')}>
                  <Volume2 size={15} />
                  {L('听一下', 'Listen')}
                </button>
                {!phrase.isChunk ? (
                  <button type="button" className="btn btn--primary btn--sm" onClick={savePhrase}>
                    {L('收入语块本', 'Save to notebook')}
                  </button>
                ) : (
                  <Link to="/review" className="btn btn--primary btn--sm">
                    {L('去复习', 'Review')} <ArrowRight size={14} />
                  </Link>
                )}
              </div>
            </>
          ) : (
            <p className="home-phrase__meaning">
              {L('在对话或翻译台遇到喜欢的表达，就把它收进语块本。', 'When you meet a phrase you love in a roleplay or the translation desk, tuck it into your notebook.')}
            </p>
          )}
        </article>

        <article className="home-rhythm card">
          <div className="home-rhythm__head">
            <div>
              <div className="eyebrow">{L('这一周', 'THIS WEEK')}</div>
              <h3>{L('节奏比强度更重要。', 'Rhythm over intensity.')}</h3>
            </div>
            <span className="home-rhythm__total">
              {weekTotal}
              <small>{L('分钟', 'min')}</small>
            </span>
          </div>
          <div className="home-bars" role="img" aria-label={L(`过去七天学习时长：${week.map((d) => `${d.weekday} ${d.minutes} 分钟`).join('，')}`, `Last seven days: ${week.map((d) => `${d.weekday} ${d.minutes} min`).join(', ')}`)}>
            {week.map((day) => (
              <div key={day.key} className={`home-bar-col ${day.isToday ? 'home-bar-col--today' : ''}`}>
                <span className="home-bar-value">{day.minutes > 0 ? day.minutes : ''}</span>
                <div className="home-bar-track">
                  <div
                    className="home-bar-fill"
                    style={{ height: `${Math.max(day.minutes > 0 ? 14 : 5, Math.round((day.minutes / maxWeek) * 100))}%` }}
                  />
                </div>
                <span className="home-bar-label">{day.isToday ? L('今天', 'Today') : day.weekday}</span>
              </div>
            ))}
          </div>
          <div className="home-rhythm__foot">
            <span>
              <Flame size={14} /> {streak} {L('天连续', 'day streak')}
            </span>
            <span>
              {L('本周共学习', 'This week:')} {activeWeekDays} {L('天', 'days')}
            </span>
          </div>
        </article>
      </section>

      <footer className="home-foot">
        <span>LingoLoom · {L('把语言，织进生活。', 'Weave a language into your life.')}</span>
        <span className="home-foot__links">
          <Link to="/settings">{L('设置与数据', 'Settings & data')}</Link>
          <span>·</span>
          <Link to="/offline">{L('离线使用', 'Offline')}</Link>
        </span>
      </footer>
    </div>
  );
}
