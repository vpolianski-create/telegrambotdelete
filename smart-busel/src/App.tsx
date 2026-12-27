import { TEST_BUILD } from './buildProfile';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BadgeToast } from './components/BadgeToast';
import { LevelUpOverlay } from './components/LevelUpOverlay';
import { RewardOverlay } from './components/RewardOverlay';
import { SessionGuard } from './components/SessionGuard';
import { Sidebar, type NavId } from './components/Sidebar';
import { reviewList } from './content/review';
import { Certificates } from './screens/Certificates';
import { Collection } from './screens/Collection';
import { Home } from './screens/Home';
import { Lesson } from './screens/Lesson';
import { Parent } from './screens/Parent';
import { Plan } from './screens/Plan';
import { Review } from './screens/Review';
import { SubjectScreen } from './screens/Subject';
import { Subjects } from './screens/Subjects';
import { Vocabulary } from './screens/Vocabulary';
import { Warmup } from './screens/Warmup';
import { resolveTheme } from './engine/theme';
import { useApp } from './store/useApp';
import { applySystemTheme, onBackButton, runBackInterceptors } from './platform';
import { needsParent, useAutoUpdate } from './update/auto';
import { startAutoUpdates } from './update';
import { startAutoSync } from './sync';

type Route =
  | { name: 'home' }
  | { name: 'subjects' }
  | { name: 'subject'; id: string }
  | { name: 'lesson'; subject: string; topic: string; attempt: number }
  | { name: 'vocab' }
  | { name: 'collection' }
  | { name: 'certs' }
  | { name: 'plan' }
  | { name: 'review' }
  | { name: 'warmup' }
  | { name: 'parent' };

/** На телефоне во время урока и повторения нижнее меню скрыто — больше места, ничего не нажать случайно. */
const IMMERSIVE: Route['name'][] = ['lesson', 'warmup', 'review'];

/** Куда ведёт «Назад» с каждого экрана (главный экран — некуда). */
const BACK: Partial<Record<Route['name'], (r: Route) => Route>> = {
  subjects: () => ({ name: 'home' }),
  subject: () => ({ name: 'subjects' }),
  lesson: (r) => ({ name: 'subject', id: (r as Extract<Route, { name: 'lesson' }>).subject }),
  vocab: () => ({ name: 'subject', id: 'english' }),
  collection: () => ({ name: 'home' }),
  certs: () => ({ name: 'collection' }),
  plan: () => ({ name: 'home' }),
  review: () => ({ name: 'home' }),
  warmup: () => ({ name: 'home' }),
  parent: () => ({ name: 'home' }),
};

export default function App() {
  const { init, ready, storage, retrySave, settings, mistakes } = useApp();
  const reviewCount = useMemo(() => reviewList(mistakes, 99).length, [mistakes]);
  const scroller = useRef<HTMLDivElement>(null);
  const [route, setRoute] = useState<Route>({ name: 'home' });

  useEffect(() => { void init(); }, [init]);
  useEffect(() => { if (!TEST_BUILD && ready) startAutoSync(); }, [ready]);
  // автообновление: Windows — сама программа, Android — свой модуль (в режиме разработки не работает)
  useEffect(() => { if (!TEST_BUILD && ready) startAutoUpdates(); }, [ready]);
  const parentBadge = useAutoUpdate(needsParent);
  useEffect(() => {
    // «Как в Windows»: берём тему системы и следим за её сменой
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const theme = resolveTheme(settings.theme, mq.matches);
      document.documentElement.dataset.theme = theme;
      applySystemTheme(settings.theme, theme === 'dark'); // заголовок окна Windows / строка состояния Android — того же цвета
    };
    apply();
    if (settings.theme !== 'system') return;
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [settings.theme]);
  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', String(settings.fontScale));
  }, [settings.fontScale]);

  const pageKey = route.name === 'lesson' ? `lesson-${route.topic}-${route.attempt}` : route.name === 'subject' ? `subject-${route.id}` : route.name;
  // новый экран всегда открывается сверху
  useEffect(() => { scroller.current?.scrollTo(0, 0); }, [pageKey]);
  // Android: системная кнопка/жест «Назад» ведёт на предыдущий экран, с главного — сворачивает приложение
  useEffect(() => onBackButton(() => {
    if (runBackInterceptors()) return true; // сначала — сам экран (закрыть раздел, грамоту…)
    const back = BACK[route.name];
    if (!back) return false;
    setRoute(back(route));
    return true;
  }), [route]);

  if (storage === 'blocked') return (
    <main role="alert" className="mx-auto max-w-lg p-6">
      {TEST_BUILD && <strong>TEST · тестовые данные</strong>}
      <h1 className="my-4 text-xl font-bold">Не удалось открыть прогресс</h1>
      <p>Запись приостановлена. Не удаляй приложение. Проверь доступ к памяти и свободное место вместе со взрослым.</p>
      <button className="mt-4 rounded-xl bg-blue-700 px-4 py-3 text-white" onClick={() => void init()}>Повторить загрузку</button>
    </main>
  );
  if (!ready) return null;
  const home = () => setRoute({ name: 'home' });
  const subjectsList = () => setRoute({ name: 'subjects' });
  const lesson = (subject: string, topic: string) => setRoute({ name: 'lesson', subject, topic, attempt: 0 });
  /** Какой пункт меню подсветить для текущего экрана. */
  const NAV: Record<Route['name'], NavId> = {
    home: 'home', warmup: 'home', subjects: 'subjects', subject: 'subjects', lesson: 'subjects', vocab: 'subjects',
    plan: 'plan', review: 'review', collection: 'collection', certs: 'collection', parent: 'parent',
  };

  return (
    <>
      {storage === 'unsaved' && (
        <div role="alert" className="fixed inset-x-2 bottom-4 z-[9999] mx-auto max-w-lg rounded-xl bg-red-900 p-3 text-white">
          Прогресс не сохранён. Не закрывай приложение. Проверь свободное место.
          <button className="block rounded-lg bg-white px-3 py-2 text-red-900" onClick={() => void retrySave()}>Повторить сохранение</button>
        </div>
      )}
      {TEST_BUILD && (
        <div style={{ height: 22, lineHeight: '22px', textAlign: 'center', background: '#92400e', color: '#fff', fontSize: 12 }}>
          TEST · тестовые данные
        </div>
      )}
      <div className="flex h-full max-sm:flex-col" style={TEST_BUILD ? { height: 'calc(100% - 22px)' } : undefined}>
        <Sidebar hiddenOnPhone={IMMERSIVE.includes(route.name)} active={NAV[route.name]} reviewCount={reviewCount} parentBadge={parentBadge} onNavigate={(id) => setRoute({ name: id } as Route)} />
        <div ref={scroller} className="h-full min-w-0 flex-1 overflow-y-auto overscroll-contain max-sm:min-h-0">
          <AnimatePresence mode="wait">
            <motion.div key={pageKey} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
              {route.name === 'home' && <Home reviewCount={reviewCount} onSubject={(id) => setRoute({ name: 'subject', id })} onSubjects={subjectsList} onTopic={lesson} onPlan={() => setRoute({ name: 'plan' })} onReview={() => setRoute({ name: 'review' })} onWarmup={() => setRoute({ name: 'warmup' })} onParent={() => setRoute({ name: 'parent' })} />}
              {route.name === 'subjects' && <Subjects onSubject={(id) => setRoute({ name: 'subject', id })} />}
              {route.name === 'subject' && (
                <SubjectScreen id={route.id} onBack={subjectsList} onTopic={(t) => lesson(route.id, t)} onVocab={() => setRoute({ name: 'vocab' })} />
              )}
              {route.name === 'lesson' && (
                <Lesson subjectId={route.subject} topicId={route.topic} onExit={() => setRoute({ name: 'subject', id: route.subject })}
                  onRetry={() => setRoute({ ...route, attempt: route.attempt + 1 })} />
              )}
              {route.name === 'vocab' && <Vocabulary onBack={() => setRoute({ name: 'subject', id: 'english' })} />}
              {route.name === 'collection' && <Collection onCerts={() => setRoute({ name: 'certs' })} />}
              {route.name === 'certs' && <Certificates onBack={() => setRoute({ name: 'collection' })} />}
              {route.name === 'plan' && <Plan onTopic={lesson} />}
              {route.name === 'review' && <Review onBack={home} />}
              {route.name === 'warmup' && <Warmup onBack={home} />}
              {route.name === 'parent' && <Parent onBack={home} />}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
      <LevelUpOverlay />
      <RewardOverlay />
      <BadgeToast />
      <SessionGuard />
    </>
  );
}
