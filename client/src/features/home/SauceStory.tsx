import '@fontsource/lalezar/arabic-400.css';
import '@fontsource/lalezar/latin-400.css';
import '@fontsource/lalezar/latin-ext-400.css';
import './sauce-story.css';
import { useEffect, useRef, useState } from 'react';
import { useMotionValueEvent, useReducedMotion, useScroll } from 'motion/react';
import { Droplets, FlaskConical, Leaf, RefreshCw } from 'lucide-react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { bottleUrl } from './stage/flavors';
import type { StoryScene } from './stage/StoryScene';

const steps = [
  { key: 'pour', icon: Droplets },
  { key: 'season', icon: Leaf },
  { key: 'stir', icon: RefreshCw },
] as const;
/** Kept beside the copy so text can change before the 3D chunk arrives. Matches `beats`. */
const starts = [0, 0.13, 0.46, 0.66, 0.87];

export function SauceStory() {
  const { t } = useTranslation();
  const reducedMotion = useReducedMotion();
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [beat, setBeat] = useState(0);
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end end'] });
  const still = Boolean(reducedMotion) || failed;

  useMotionValueEvent(scrollYProgress, 'change', (value) => setBeat(starts.filter((start) => value >= start).length - 1));

  useEffect(() => {
    if (still) return;
    let cancelled = false;
    let scene: StoryScene | null = null;
    void import('./stage/StoryScene').then(async ({ StoryScene }) => {
      if (cancelled || !canvas.current) return;
      scene = new StoryScene(canvas.current, () => scrollYProgress.get(), (color) => stage.current?.style.setProperty('--story-bg', color));
      await scene.start();
      if (cancelled) scene.dispose(); else setReady(true);
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; scene?.dispose(); setReady(false); };
  }, [still, scrollYProgress]);

  return (
    <section ref={section} className={`sauce-story${still ? ' is-still' : ''}`} aria-labelledby="hero-title" data-beat={still ? undefined : beat} data-ready={ready || undefined}>
      <div className="story-stage" ref={stage}>
        <div className="story-beat story-title">
          <h1 id="hero-title">{t('landing.hero.headline')} {t('landing.hero.innovate')}</h1>
        </div>
        <img className="story-still" src={bottleUrl('hot-chili')} alt="" fetchPriority="high" />
        {!still && <canvas ref={canvas} aria-hidden="true" />}
        <div className="story-beat story-intro">
          <p>{t('landing.hero.description')}</p>
          <div className="hero-actions">
            <Link to="/products" className="story-link">{t('landing.hero.start')}</Link>
            <Link to="/lab" className="story-button"><FlaskConical size={19} aria-hidden="true" />{t('landing.hero.explore')}</Link>
          </div>
        </div>
        <ol className="story-steps">
          {steps.map(({ key, icon: Icon }) => <li key={key} className={`story-beat story-${key}`}>
            <h2><Icon size={30} aria-hidden="true" />{t(`landing.story.${key}.title`)}</h2>
            <p>{t(`landing.story.${key}.description`)}</p>
          </li>)}
        </ol>
        <div className="story-beat story-finale">
          <h2>{t('landing.story.finale.title')}</h2>
          <Link to="/lab" className="story-button"><FlaskConical size={20} aria-hidden="true" />{t('landing.story.finale.action')}</Link>
        </div>
      </div>
    </section>
  );
}
