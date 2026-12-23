import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { useUiCopy } from '../lib/ui';

export default function NotFoundPage() {
  const { L } = useUiCopy();
  return (
    <div style={{ minHeight: '60vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 14 }}>
      <div style={{ width: 68, height: 68, borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'var(--surface-2)', color: 'var(--muted)' }}>
        <Compass size={28} />
      </div>
      <div className="eyebrow">{L('404 · 走错片场', '404 · Wrong scene')}</div>
      <h1 style={{ fontSize: 'clamp(36px, 6vw, 62px)' }}>
        {L('这页', 'This page')} <em className="serif-italic">{L('还没写进剧本', 'isn’t in the script')}</em>.
      </h1>
      <p className="muted" style={{ maxWidth: 420 }}>
        {L('别担心，语言学习本来就充满岔路。回到首页，重新选一个场景开始。', 'No worries — language learning is full of detours. Head home and pick a scene.')}
      </p>
      <Link to="/" className="btn btn--primary" style={{ marginTop: 8 }}>
        <ArrowLeft size={16} /> {L('回到首页', 'Back home')}
      </Link>
    </div>
  );
}
