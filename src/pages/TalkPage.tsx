import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Lock,
  MessageCircle,
  Mic,
  Play,
  Settings,
  Sparkles,
  Target,
  Volume2,
} from 'lucide-react';
import { Artwork } from '../components/Artwork';
import { Avatar, Modal, Waveform } from '../components/ui';
import { useAppStore, hasAiConfig, getActiveConnection } from '../store';
import { allScenarios, freeTalkScenario } from '../data/content';
import { EMOTIONS, EMOTION_MAP, LEVEL_LABELS, SCENARIO_CATEGORY_LABELS } from '../data/catalog';
import { getAccent, getLanguage } from '../data/languages';
import { translationFor, useUiCopy } from '../lib/ui';
import type { Cefr, EmotionId, Scenario } from '../types';

export default function TalkPage() {
  const navigate = useNavigate();
  const { locale, L } = useUiCopy();
  const profile = useAppStore((state) => state.profile);
  const settings = useAppStore((state) => state.settings);
  const customContent = useAppStore((state) => state.customContent);
  const beginConversation = useAppStore((state) => state.beginConversation);
  const addMessage = useAppStore((state) => state.addMessage);
  const pushToast = useAppStore((state) => state.pushToast);

  const language = getLanguage(profile.learningLanguage);
  const scenarios = useMemo(
    () => allScenarios(customContent).filter((scenario) => scenario.language === profile.learningLanguage),
    [customContent, profile.learningLanguage],
  );
  const aiReady = hasAiConfig({ settings });
  const activeConnection = getActiveConnection({ settings });

  const [accentId, setAccentId] = useState(profile.accentId);
  const [emotion, setEmotion] = useState<EmotionId>(scenarios[0]?.defaultEmotion ?? 'warm');
  const [level, setLevel] = useState<Cefr>(profile.level);
  const [selected, setSelected] = useState<Scenario | null>(null);

  useEffect(() => {
    setAccentId(profile.accentId);
    setLevel(profile.level);
    const first = allScenarios(customContent).find((scenario) => scenario.language === profile.learningLanguage);
    setEmotion(first?.defaultEmotion ?? 'warm');
    setSelected(null);
  }, [profile.learningLanguage, profile.accentId, profile.level, customContent]);

  const accent = getAccent(profile.learningLanguage, accentId);
  const selectedAccent = selected ? getAccent(profile.learningLanguage, accentId) : accent;
  const emotionDef = EMOTION_MAP[emotion] ?? EMOTION_MAP.warm;

  const start = (scenario: Scenario) => {
    const engine: 'ai' | 'demo' = aiReady ? 'ai' : 'demo';
    if (engine === 'demo' && scenario.demo.length === 0) {
      pushToast(L('这个场景需要接入 AI 才能开始。', 'This scene needs an AI connection to start.'), 'info');
      navigate('/settings');
      return;
    }
    const chosenAccent = getAccent(profile.learningLanguage, accentId);
    beginConversation({
      scenarioId: scenario.id,
      emotion,
      accentId: chosenAccent.id,
      level,
      engine,
    });
    addMessage({
      role: 'assistant',
      text: scenario.opening.text,
      translation: translationFor(scenario.opening.translation, profile.learningLanguage, locale),
      engine,
    });
    navigate('/talk/session');
  };

  const startFreeTalk = () => {
    if (!aiReady) {
      navigate('/settings');
      return;
    }
    const freeTalk = freeTalkScenario(profile.learningLanguage, accentId, level);
    start(freeTalk);
  };

  const openScenario = (scenario: Scenario) => {
    setSelected(scenario);
    if (scenario.defaultEmotion) setEmotion(scenario.defaultEmotion);
  };

  const accentLabel = accent.label[locale];
  const freeTalk = freeTalkScenario(profile.learningLanguage, accentId, level);

  return (
    <div className="talk-page">
      <header className="talk-head">
        <div className="talk-head__copy">
          <div className="eyebrow">
            <Sparkles size={13} />
            {L('沉浸对话 · AI ROLEPLAY', 'AI ROLEPLAY')}
          </div>
          <h1>
            {L('一位母语者，', 'A native speaker,')}
            <br />
            <em className="serif-italic">{L('按你的方式来。', 'on your terms.')}</em>
          </h1>
          <p>
            {L(
              '选一个真实的生活切片，调好口音和情绪。AI 会像一位有脾气的母语朋友，陪你把话说完、把事办成。',
              'Pick a slice of real life, tune the accent and mood. Your AI companion stays in character while you finish the thought — and the task.',
            )}
          </p>
          <div className="talk-head__status">
            {aiReady ? (
              <>
                <span className="talk-status-dot talk-status-dot--on" />
                {L('AI 已接入', 'AI connected')} · {activeConnection.provider.name} · {activeConnection.model}
                <Link to="/settings" className="talk-inline-link">
                  {L('切换', 'Change')}
                </Link>
              </>
            ) : (
              <>
                <span className="talk-status-dot" />
                {L('离线剧本模式', 'Offline demo mode')} · {L('接入任意大模型后解锁自由对话', 'Connect any model to unlock free talk')}
                <Link to="/settings" className="talk-inline-link">
                  {L('去接入', 'Connect')} <ArrowUpRight size={12} />
                </Link>
              </>
            )}
          </div>
        </div>
        <div className="talk-head__visual" aria-hidden="true">
          <div className="talk-head__orb" />
          <div className="talk-head__personas">
            {scenarios.slice(0, 4).map((scenario, index) => (
              <span key={scenario.id} style={{ transform: `rotate(${[-7, 4, -3, 8][index]}deg)` }}>
                <Avatar
                  name={scenario.persona.name}
                  avatar={scenario.persona.avatar}
                  size="lg"
                  tone={['gold', 'sky', 'rose', 'lavender'][index % 4]}
                />
              </span>
            ))}
            {!scenarios.length ? (
              <span>
                <Avatar name="Alex" size="lg" tone="gold" />
              </span>
            ) : null}
          </div>
          <div className="talk-head__bubble">
            <Waveform bars={5} />
            <span>{L('10 种情绪 · 8 种口音 · 真实反应', '10 moods · accents · real reactions')}</span>
          </div>
          <div className="talk-head__sticker">
            <Mic size={13} /> {L('可以开口，也可以打字', 'Speak or type')}
          </div>
        </div>
      </header>

      <section className="talk-tuner card" aria-label={L('调整对话氛围', 'Tune the encounter')}>
        <div className="talk-tuner__head">
          <div>
            <div className="eyebrow">{L('调一下氛围', 'TUNE THE ENCOUNTER')}</div>
            <h2>{L('同一门语言，', 'Same language,')} <em className="serif-italic">{L('不同的声音。', 'different voices.')}</em></h2>
          </div>
          <div className="talk-tuner__summary">
            <span className="talk-tuner__chip">{accentLabel}</span>
            <span className="talk-tuner__chip">{emotionDef.emoji} {emotionDef.label[locale]}</span>
            <span className="talk-tuner__chip">{LEVEL_LABELS[level][locale]}</span>
          </div>
        </div>

        <div className="talk-tuner__rows">
          <div className="talk-tuner__row">
            <span className="talk-tuner__label">{L('口音', 'Accent')}</span>
            <div className="talk-tuner__options no-scrollbar" role="group" aria-label={L('选择口音', 'Choose an accent')}>
              {language.accents.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`chip ${accentId === item.id ? 'chip--active' : ''}`}
                  aria-pressed={accentId === item.id}
                  onClick={() => setAccentId(item.id)}
                >
                  {item.label[locale]}
                </button>
              ))}
            </div>
          </div>
          <div className="talk-tuner__row">
            <span className="talk-tuner__label">{L('情绪', 'Mood')}</span>
            <div className="talk-tuner__options talk-tuner__options--wrap" role="group" aria-label={L('选择情绪', 'Choose a mood')}>
              {EMOTIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`chip ${emotion === item.id ? 'chip--active' : ''}`}
                  aria-pressed={emotion === item.id}
                  onClick={() => setEmotion(item.id)}
                >
                  <span aria-hidden="true">{item.emoji}</span> {item.label[locale]}
                </button>
              ))}
            </div>
          </div>
          <div className="talk-tuner__row">
            <span className="talk-tuner__label">{L('难度', 'Level')}</span>
            <div className="talk-tuner__options" role="group" aria-label={L('选择难度', 'Choose a level')}>
              {(['A1', 'A2', 'B1', 'B2', 'C1'] as Cefr[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`chip chip--sm ${level === item ? 'chip--active' : ''}`}
                  aria-pressed={level === item}
                  onClick={() => setLevel(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="talk-scenes">
        <div className="section-head">
          <div>
            <div className="eyebrow">{L('挑一个场景', 'CHOOSE YOUR SCENE')}</div>
            <h2>
              {L('今天，想在哪里', 'Where do you want to')} <em className="serif-italic">{L('开口？', 'start?')}</em>
            </h2>
          </div>
          <span className="talk-count">
            {scenarios.length} {L('个场景', 'scenes')} · {L('每次 5–12 分钟', '5–12 min each')}
          </span>
        </div>

        {scenarios.length > 0 ? (
          <div className="talk-grid">
            {scenarios.map((scenario, index) => {
              const scenarioAccent = getAccent(profile.learningLanguage, accentId);
              const canStart = aiReady || scenario.demo.length > 0;
              return (
                <button
                  key={scenario.id}
                  type="button"
                  className={`talk-card ${index === 0 ? 'talk-card--lead' : ''}`}
                  onClick={() => openScenario(scenario)}
                  aria-label={L(`打开场景：${scenario.title[locale]}`, `Open scene: ${scenario.title[locale]}`)}
                >
                  <div className="talk-card__art">
                    <Artwork variant={scenario.art} />
                    <div className="talk-card__badges">
                      <span className="talk-card__badge">{SCENARIO_CATEGORY_LABELS[scenario.category]?.[locale]}</span>
                      <span className="talk-card__badge talk-card__badge--level">{scenario.level}</span>
                    </div>
                    {!canStart ? (
                      <span className="talk-card__locked">
                        <Lock size={12} /> {L('需接入 AI', 'Needs AI')}
                      </span>
                    ) : null}
                    <span className="talk-card__time">
                      <Clock size={12} /> {scenario.minutes} {L('分钟', 'min')}
                    </span>
                  </div>
                  <div className="talk-card__body">
                    <div className="talk-card__kicker">
                      {scenarioAccent.label[locale]} · {scenario.persona.name}
                    </div>
                    <h3>{scenario.title[locale]}</h3>
                    <p>{scenario.subtitle[locale]}</p>
                    <div className="talk-card__footer">
                      <div className="talk-card__persona">
                        <Avatar
                          name={scenario.persona.name}
                          avatar={scenario.persona.avatar}
                          size="sm"
                          tone={['coral', 'gold', 'sky', 'rose', 'lavender', 'forest'][index % 6]}
                        />
                        <span>
                          <strong>{scenario.persona.name}</strong>
                          <small>{scenario.persona.role[locale]}</small>
                        </span>
                      </div>
                      <span className="talk-card__go">
                        <span>
                          {scenario.tasks.length} {L('个任务', 'tasks')}
                        </span>
                        <span className="talk-card__go-icon">
                          <ArrowUpRight size={16} />
                        </span>
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="talk-empty card">
            <div className="talk-empty__art">
              <Artwork variant="studio" />
            </div>
            <div>
              <div className="eyebrow">{L('还没有本地场景', 'NO LOCAL SCENES YET')}</div>
              <h3>{L(`用${language.name[locale]}，随便聊聊。`, `Just talk in ${language.name[locale]}.`)}</h3>
              <p>
                {L(
                  '这个语言暂时没有预设剧本，但接入 AI 后可以直接自由对话。所有口音与情绪依然可用。',
                  'There’s no scripted scene for this language yet, but with an AI connection you can free-talk in any accent and mood.',
                )}
              </p>
            </div>
          </div>
        )}
      </section>

      <section className="talk-free">
        <div className="talk-free__copy">
          <div className="talk-free__eyebrow">
            <Sparkles size={13} /> {L('没有剧本？', 'NO SCRIPT?')}
          </div>
          <h2>
            {L('那就', 'Then just')} <em className="serif-italic">{L('随便聊聊。', 'talk.')}</em>
          </h2>
          <p>
            {L(
              '今天真正想聊的事、刚看完的电影、最近的一点小烦恼——像朋友一样，从一句“嘿”开始。',
              'Something on your mind, a film you just saw, a small worry from the week — start like friends do, with a simple “hey”.',
            )}
          </p>
          <div className="talk-free__meta">
            <span><MessageCircle size={14} /> {freeTalk.persona.name} · {freeTalk.persona.role[locale]}</span>
            <span><Volume2 size={14} /> {accent.label[locale]}</span>
            <span><Sparkles size={14} /> {emotionDef.label[locale]}</span>
          </div>
          {aiReady ? (
            <button type="button" className="btn btn--on-dark" onClick={startFreeTalk}>
              <Play size={14} fill="currentColor" />
              {L('开始自由对话', 'Start a free talk')}
              <ArrowRight size={15} className="btn__arrow" />
            </button>
          ) : (
            <Link to="/settings" className="btn btn--on-dark">
              <Settings size={14} />
              {L('接入 AI 后开始自由对话', 'Connect an AI to free-talk')}
              <ArrowRight size={15} className="btn__arrow" />
            </Link>
          )}
        </div>
        <div className="talk-free__art" aria-hidden="true">
          <Artwork variant="rain" />
        </div>
      </section>

      <p className="talk-footnote">
        {L(
          '每一场对话都会在结束后变成：任务清单、纠错笔记与可复习的语块。',
          'Every conversation turns into a task checklist, a correction notebook and reviewable chunks.',
        )}
      </p>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        wide
        eyebrow={selected ? `${SCENARIO_CATEGORY_LABELS[selected.category]?.[locale]} · ${selected.level} · ${selected.minutes} ${L('分钟', 'min')}` : undefined}
        title={selected ? selected.title[locale] : ''}
        footer={
          selected ? (
            <>
              <button type="button" className="btn btn--ghost" onClick={() => setSelected(null)}>
                {L('再想想', 'Not yet')}
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => {
                  const scenario = selected;
                  setSelected(null);
                  start(scenario);
                }}
                disabled={!aiReady && selected.demo.length === 0}
              >
                <Play size={14} fill="currentColor" />
                {aiReady ? L('开始对话', 'Start roleplay') : L('开始离线示范', 'Start offline demo')}
                <ArrowRight size={15} className="btn__arrow" />
              </button>
            </>
          ) : null
        }
      >
        {selected ? (
          <div className="talk-modal">
            <div className="talk-modal__banner">
              <Artwork variant={selected.art} />
              <div className="talk-modal__banner-chips">
                <span className="badge badge--dark">{selectedAccent.label[locale]}</span>
                <span className="badge badge--dark">{emotionDef.emoji} {emotionDef.label[locale]}</span>
              </div>
            </div>
            <p className="talk-modal__desc">{selected.description[locale]}</p>
            <div className="talk-modal__persona">
              <Avatar name={selected.persona.name} avatar={selected.persona.avatar} size="md" tone="gold" />
              <div>
                <strong>{selected.persona.name} <span>· {selected.persona.role[locale]}</span></strong>
                <p>{selected.persona.bio[locale]}</p>
              </div>
              <Waveform bars={4} />
            </div>
            <div className="talk-modal__grid">
              <div className="talk-modal__block">
                <span className="eyebrow">{L('场景', 'THE SCENE')}</span>
                <p>{selected.setting[locale]}</p>
              </div>
              <div className="talk-modal__block">
                <span className="eyebrow">{L('你的隐藏任务', 'YOUR MISSION')}</span>
                <p>{selected.mission[locale]}</p>
              </div>
            </div>
            <div className="talk-modal__tasks">
              <span className="eyebrow">{L('这场对话的小目标', 'TINY GOALS FOR THIS SCENE')}</span>
              <ul>
                {selected.tasks.map((task) => (
                  <li key={task.id}>
                    <Target size={14} />
                    <span>{task.label[locale]}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="talk-modal__note">
              {aiReady ? (
                <>
                  <CheckCircle2 size={15} />
                  {L('AI 已接入：会自由回应，并在结束后整理你的错误与语块。', 'AI is connected: it will respond freely and gather your corrections and chunks afterwards.')}
                </>
              ) : (
                <>
                  <Sparkles size={15} />
                  {L('当前为离线示范：你会体验一段完整剧本与课后复盘。接入 AI 后可自由对话。', 'Offline demo: you’ll play a complete scripted scene and recap. Connect an AI for open-ended replies.')}
                </>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
