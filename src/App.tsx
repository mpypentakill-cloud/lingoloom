import { useEffect } from 'react';
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import HomePage from './pages/HomePage';
import TalkPage from './pages/TalkPage';
import SessionPage from './pages/SessionPage';
import RecapPage from './pages/RecapPage';
import LibraryPage from './pages/LibraryPage';
import LessonPlayerPage from './pages/LessonPlayerPage';
import ReviewPage from './pages/ReviewPage';
import TranslatePage from './pages/TranslatePage';
import OfflinePage from './pages/OfflinePage';
import SettingsPage from './pages/SettingsPage';
import NotFoundPage from './pages/NotFoundPage';
import { useAppStore } from './store';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function ThemeAndLocale() {
  const theme = useAppStore((state) => state.profile.theme);
  const locale = useAppStore((state) => state.profile.uiLocale);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0f1712' : '#173F2E');
  }, [theme, locale]);
  return null;
}

export default function App() {
  return (
    <HashRouter>
      <ThemeAndLocale />
      <ScrollToTop />
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="talk" element={<TalkPage />} />
          <Route path="talk/session" element={<SessionPage />} />
          <Route path="talk/recap" element={<RecapPage />} />
          <Route path="library" element={<LibraryPage />} />
          <Route path="library/:lessonId" element={<LessonPlayerPage />} />
          <Route path="review" element={<ReviewPage />} />
          <Route path="translate" element={<TranslatePage />} />
          <Route path="offline" element={<OfflinePage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
