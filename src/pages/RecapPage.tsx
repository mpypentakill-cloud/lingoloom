import { useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Layers,
  MessageCircle,
  RotateCcw,
  Sparkles,
  Target,
  Volume2,
} from 'lucide-react';
import { Avatar, EmptyState, ProgressRing } from '../components/ui';
import { useAppStore, getDueChunks, hasAiConfig } from '../store';
import { allScenarios, freeTalkScenario } from '../data/content';
import { getAccent, getLanguage } from '../data/languages';
import { ERROR_CATEGORY_MAP, LEVEL_LABELS, SCENARIO_CATEGORY_LABELS } from '../data/catalog';
import { speakText, stopSpeaking } from '../lib/audio';
import { formatMonthDay } from '../lib/date';
import { localized, translationFor, useUiCopy } from '../lib/ui';
import type { Scenario } from '../types';

export default function RecapPage() {
  const navigate = useNavigate();
  const { locale, L } = useUiCopy();
  const lastSession = useAppStore((state) => state.lastSession);
  const sessions = useAppStore((state) => state.sessions);
  const profile = useAppStore((state) => state.profile);
  const settings = useAppStore((state) => state.settings);
  const chunks = useAppStore((state) => state.chunks);
  const customContent = useAppStore((state) => state.customContent);
  const addChunk = useAppStore((state) => state.addChunk);
  const beginConversation = useAppStore((state) => state.beginConversation);
  const addMessage = useAppStore((state) => state.addMessage);
  const pushToast = useAppStore((state) => state.pushToast);

  const session = lastSession ?? sessions[0] ?? null;
  const dueChunks = useMemo(() => getDueChunks({ chunks }), [chunks]);

  useEffect(() => () => stopSpeaking(), []);

  if (!session) {
    return (
      <div className="recap-page">
        <EmptyState
          icon={<MessageCircle size={24} />}
          title={L('还没有可以复盘的对话。', 'No conversations to look back on yet.')}
          description={L('去挑一个场景，和一位母语者聊上几分钟。结束后，这里会留下你的任务、纠错和语块。', 'Pick a scene and talk with a native speaker for a few minutes. Afterwards, your tasks, corrections and chunks will live here.')}
          action={
            <Link to="/talk" className="btn btn--primary">
              {L('去选一个场景', 'Choose a scene')} <ArrowRight size={15} />
            </Link>
          }
        />
      </div>
    );
  }

  const language = getLanguage(session.language);
  const accent = getAccent(session.language, session.accentId);
  const doneTasks = session.tasks.filter((task) => session.taskProgress.includes(task.id));
  const allDone = session.tasks.length > 0 && doneTasks.length === session.tasks.length;
  const category = allScenarios(customContent).find((item) => item.id === session.scenarioId)?.category;
  const headline = localized(session.headline, locale) || L('这一场，你开口了。', 'You opened the door.');
  const note = localized(session.note, locale);

  const playChunk = (text: string) => {
    void speakText(text, { accent: getAccent(session.language, session.accentId), settings });
  };

  const saveAllChunks = () => {
    if (!session.chunks.length) return;
    for (const chunk of session.chunks) {
      addChunk({
        text: chunk.text,
        meaning: locale === 'zh' ? chunk.meaning.zh : chunk.meaning.en,
        meaningEn: chunk.meaning.en,
        example: chunk.example,
        language: session.language,
        source: localized(session.scenarioTitle, locale),
        sourceId: session.scenarioId,
        tags: category ? [category] : undefined,
      });
    }
    pushToast(L('语块已收入复习本。', 'Chunks saved to your review notebook.'));
  };

  const practiceAgain = () => {
    const existing = allScenarios(customContent).find((item) => item.id === session.scenarioId);
    const scenario: Scenario | undefined =
      existing ?? (session.scenarioId === 'free-talk' ? freeTalkScenario(session.language, session.accentId, profile.level) : undefined);
    if (!scenario) {
      navigate('/talk');
      return;
    }
    const aiReady = hasAiConfig({ settings });
    const engine: 'ai' | 'demo' = aiReady ? 'ai' : 'demo';
    if (engine === 'demo' && scenario.demo.length === 0) {
      pushToast(L('再练一次需要先接入 AI。', 'To practice again, connect an AI first.'), 'info');
      navigate('/settings');
      return;
    }
    beginConversation({
      scenarioId: scenario.id,
      emotion: session.emotion,
      accentId: session.accentId,
      level: profile.level,
      engine,
    });
    addMessage({
      role: 'assistant',
      text: scenario.opening.text,
      translation: translationFor(scenario.opening.translation, session.language, locale),
      engine,
    });
    navigate('/talk/session');
  };

  return (
    <div className="recap-page">
      <div className="recap-topline">
        <Link to="/talk" className="recap-back">
          <ArrowLeft size={15} /> {L('回到对话大厅', 'Back to talk')}
        </Link>
        <span className="recap-date">
          {L('最近一次复盘', 'Latest recap')} · {formatMonthDay(locale, session.endedAt)}
        </span>
      </div>

      <header className="recap-hero">
        <div className="recap-hero__copy">
          <div className="eyebrow">
            <Sparkles size={13} /> {L('SESSION RECAP · 课后复盘', 'SESSION RECAP')}
          </div>
          <h1>
            {headline}
          </h1>
          <p className="recap-hero__sub">
            {L('和', 'With')} <strong>{session.personaName}</strong> · {localized(session.scenarioTitle, locale)} ·{' '}
            {accent.label[locale]} · {L('情绪', 'mood')} {EMOTION_EMOJI[session.emotion] ?? ''}
          </p>
          <div className="recap-hero__chips">
            <span className="badge badge--green">
              <CheckCircle2 size={12} /> {session.engine === 'demo' ? L('离线示范', 'Offline demo') : L('AI 对话', 'AI conversation')}
            </span>
            <span className="badge badge--neutral">{LEVEL_LABELS[profile.level][locale]}</span>
            {category ? <span className="badge badge--neutral">{SCENARIO_CATEGORY_LABELS[category]?.[locale]}</span> : null}
            <span className="badge badge--neutral">
              <Clock size={11} /> {session.turns} {L('轮开口', 'learner turns')}
            </span>
          </div>
        </div>
        <div className="recap-score">
          <ProgressRing value={session.score} size={132} stroke={9} color="var(--accent)" track="var(--surface-3)" label={L(`本场得分 ${session.score}`, `Session score ${session.score}`)}>
            <div className="recap-score__num">
              {session.score}
              <small>/ 100</small>
            </div>
          </ProgressRing>
          <div className="recap-score__label">
            {L('开口指数', 'Speaking score')}
            <span>{L('不是考试，是你今天的勇气与完成度。', 'Not a test — just your courage and follow-through today.')}</span>
          </div>
        </div>
      </header>

      <div className="recap-stats">
        <div className="recap-stat">
          <span className="recap-stat__icon"><MessageCircle size={17} /></span>
          <div>
            <span>{L('你说了', 'You spoke')}</span>
            <strong>{session.turns} <small>{L('轮', 'turns')}</small></strong>
          </div>
        </div>
        <div className="recap-stat">
          <span className="recap-stat__icon recap-stat__icon--gold"><Target size={17} /></span>
          <div>
            <span>{L('任务完成', 'Tasks done')}</span>
            <strong>{doneTasks.length} <small>/ {session.tasks.length}</small></strong>
          </div>
        </div>
        <div className="recap-stat">
          <span className="recap-stat__icon recap-stat__icon--coral"><Sparkles size={17} /></span>
          <div>
            <span>{L('顺手纠错', 'Corrections')}</span>
            <strong>{session.corrections.length} <small>{L('处', 'notes')}</small></strong>
          </div>
        </div>
        <div className="recap-stat">
          <span className="recap-stat__icon recap-stat__icon--sky"><Layers size={17} /></span>
          <div>
            <span>{L('新语块', 'New chunks')}</span>
            <strong>{session.chunks.length} <small>{L('个', 'saved')}</small></strong>
          </div>
        </div>
      </div>

      <div className="recap-grid">
        <div className="recap-main">
          {note ? (
            <section className="recap-note card">
              <div className="recap-note__mark">“</div>
              <div>
                <div className="eyebrow">{L('教练的话', 'A NOTE FROM YOUR COACH')}</div>
                <p>{note}</p>
              </div>
            </section>
          ) : null}

          <section className="recap-section">
            <div className="recap-section__head">
              <div>
                <div className="eyebrow">{L('任务回看', 'MISSION CHECK')}</div>
                <h2>{allDone ? L('三件小事，都办成了。', 'Every little goal — done.') : L('办成了这些，下次再补上剩下的。', 'Here’s what you pulled off.')}</h2>
              </div>
              <span className="recap-count">{doneTasks.length}/{session.tasks.length}</span>
            </div>
            <div className="recap-tasks card">
              {session.tasks.map((task) => {
                const done = session.taskProgress.includes(task.id);
                return (
                  <div key={task.id} className={`recap-task ${done ? 'recap-task--done' : ''}`}>
                    <span className="recap-task__check">{done ? <CheckCircle2 size={20} /> : <span className="recap-task__empty" />}</span>
                    <div>
                      <strong>{task.label[locale]}</strong>
                      {task.hint ? <p>{task.hint[locale]}</p> : null}
                    </div>
                    <span className={`badge ${done ? 'badge--green' : 'badge--neutral'}`}>
                      {done ? L('完成', 'Done') : L('下次继续', 'Next time')}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="recap-section">
            <div className="recap-section__head">
              <div>
                <div className="eyebrow">{L('值得再看一眼', 'WORTH ANOTHER LOOK')}</div>
                <h2>{session.corrections.length ? L('这些小地方，顺手记住了。', 'Tuck these little fixes in your pocket.') : L('这一场几乎没有需要纠正的地方。', 'Almost nothing needed fixing this time.')}</h2>
              </div>
              {session.corrections.length ? (
                <Link to="/review" className="recap-link">
                  {L('去错误语料本', 'Open error notebook')} <ArrowRight size={14} />
                </Link>
              ) : null}
            </div>
            {session.corrections.length ? (
              <div className="recap-corrections">
                {session.corrections.map((correction) => {
                  const cat = ERROR_CATEGORY_MAP[correction.category];
                  const explanation = locale === 'en' && correction.explanationEn ? correction.explanationEn : correction.explanation;
                  return (
                    <div key={correction.id} className="recap-correction card" style={{ borderLeftColor: cat?.color ?? 'var(--accent)' }}>
                      <div className="recap-correction__top">
                        <span className="recap-correction__wrong">{correction.wrong}</span>
                        <ArrowRight size={15} />
                        <span className="recap-correction__right">{correction.correct}</span>
                        <span className="badge badge--neutral" style={{ marginLeft: 'auto' }}>{cat?.label[locale] ?? correction.category}</span>
                      </div>
                      <p>{explanation}</p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="recap-encourage card">
                <CheckCircle2 size={22} />
                <div>
                  <strong>{L('说得很稳。', 'You sounded steady.')}</strong>
                  <p>{L('没有发现影响理解或自然度的表达。下一次可以试着把句子再说长一点，或者多问对方一个问题。', 'No corrections that affect clarity or naturalness. Next time, try adding one more detail or asking a follow-up question.')}</p>
                </div>
              </div>
            )}
          </section>

          <section className="recap-section">
            <div className="recap-section__head">
              <div>
                <div className="eyebrow">{L('可以带走的语块', 'CHUNKS TO TAKE WITH YOU')}</div>
                <h2>{session.chunks.length ? L('下次开口，直接拿来用。', 'Steal these for next time.') : L('这一场没有新语块，也没关系。', 'No new chunks this time — that’s okay.')}</h2>
              </div>
              {session.chunks.length ? (
                <button type="button" className="recap-link" onClick={saveAllChunks}>
                  <Layers size={14} /> {L('全部收入语块本', 'Save all to notebook')}
                </button>
              ) : null}
            </div>
            {session.chunks.length ? (
              <div className="recap-chunks">
                {session.chunks.map((chunk, index) => (
                  <div key={`${chunk.text}-${index}`} className="recap-chunk card">
                    <div className="recap-chunk__top">
                      <span className="recap-chunk__index">{String(index + 1).padStart(2, '0')}</span>
                      <button type="button" className="icon-btn icon-btn--sm icon-btn--bordered" onClick={() => playChunk(chunk.text)} aria-label={L('朗读语块', 'Play chunk')}>
                        <Volume2 size={14} />
                      </button>
                    </div>
                    <p className="recap-chunk__text">{chunk.text}</p>
                    <p className="recap-chunk__meaning">{chunk.meaning[locale]}</p>
                    {chunk.example ? <p className="recap-chunk__example">{chunk.example}</p> : null}
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        </div>

        <aside className="recap-side">
          <section className="recap-side__card card">
            <div className="eyebrow">{L('这一场之后', 'AFTER THIS SCENE')}</div>
            <h3>{L('把刚刚的，留下来。', 'Make it stay.')}</h3>
            <div className="recap-next">
              <Link to="/review" className="recap-next__item">
                <span className="recap-next__icon"><Layers size={16} /></span>
                <span>
                  <strong>{L('复习到期语块', 'Review due chunks')}</strong>
                  <small>{dueChunks.length > 0 ? L(`${dueChunks.length} 个正在等你`, `${dueChunks.length} waiting`) : L('今天的都清空了', 'All clear for today')}</small>
                </span>
                <ArrowRight size={14} />
              </Link>
              <Link to="/library" className="recap-next__item">
                <span className="recap-next__icon recap-next__icon--gold"><BookOpen size={16} /></span>
                <span>
                  <strong>{L('听一篇 i+1 内容', 'Listen to an i+1 piece')}</strong>
                  <small>{L('把刚学到的说法再听一遍', 'Hear the new phrases in the wild')}</small>
                </span>
                <ArrowRight size={14} />
              </Link>
            </div>
          </section>

          <section className="recap-side__card recap-side__card--dark card card--ink">
            <Sparkles size={18} />
            <h3>{L('同一场，再来一次？', 'Run it back?')}</h3>
            <p>{L('换一个口音或情绪，看看自己是不是更松弛。', 'Try a different accent or mood and see if it feels easier the second time.')}</p>
            <button type="button" className="btn btn--on-dark btn--block" onClick={practiceAgain}>
              <RotateCcw size={15} /> {L('再练一次', 'Practice again')}
            </button>
          </section>

          <div className="recap-side__links">
            <Link to="/" className="btn btn--ghost btn--block">
              <ArrowLeft size={14} /> {L('回到首页', 'Back home')}
            </Link>
            <Link to="/talk" className="btn btn--secondary btn--block">
              {L('换一个场景', 'Try another scene')} <ArrowRight size={14} />
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}

const EMOTION_EMOJI: Record<string, string> = {
  warm: '☀️',
  cheerful: '✨',
  calm: '🌿',
  playful: '😏',
  empathetic: '💛',
  strict: '🎯',
  dramatic: '🎭',
  shy: '🫣',
  curious: '🔎',
  formal: '🎩',
};
