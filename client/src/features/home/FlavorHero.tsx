import '@fontsource/lalezar/arabic-400.css';
import '@fontsource/lalezar/latin-400.css';
import '@fontsource/lalezar/latin-ext-400.css';
import './flavor-hero.css';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { animate, useReducedMotion } from 'motion/react';
import { ArrowRight, ChevronLeft, ChevronRight, FlaskConical } from 'lucide-react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { localized } from '../products/catalog';
import { useCatalog } from '../products/catalogContext';
import { productLabPath } from '../products/labSelection';
import { bottleUrl, flavorOrder, flavors, type FlavorId } from './stage/flavors';
import type { FlavorScene } from './stage/FlavorScene';

const SWIPE = 70;

/** Two halves meet behind the bottle, so the giant name stays readable around it. */
function GiantName({ value }: { value: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = ref.current!;
    const fit = () => {
      const style = getComputedStyle(element);
      const halves = [...element.children] as HTMLElement[];
      // Measure at the size in effect: the reduced-motion rule can delay size changes.
      const current = parseFloat(style.fontSize);
      const widths = halves.map((half) => half.getBoundingClientRect().width / current);
      const gap = parseFloat(style.columnGap) || 0;
      const joined = style.getPropertyValue('--joined').trim() === '1';
      const available = element.clientWidth - gap;
      const size = joined ? available / (widths[0]! + widths[1]!) : available / 2 / Math.max(...widths);
      const next = Math.min(size, element.clientHeight * 0.92);
      if (Math.abs(next - current) > 0.5) element.style.fontSize = `${next}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    // The halves also resize when the display font arrives.
    for (const target of [element, ...element.children]) observer.observe(target);
    return () => observer.disconnect();
  }, [value]);
  const [first, second] = value.split('|');
  return <div className={`flavor-name${first?.endsWith('ـ') ? ' is-cursive' : ''}`} ref={ref} aria-hidden="true"><span>{first}</span><span>{second}</span></div>;
}

export function FlavorHero() {
  const { t, i18n } = useTranslation();
  const { products } = useCatalog();
  const reducedMotion = useReducedMotion();
  const choices = flavorOrder.flatMap((id) => { const product = products.find((item) => item.id === id); return product ? [{ id, product }] : []; });
  const [selected, setSelected] = useState<FlavorId>(flavorOrder[0]!);
  const [shown, setShown] = useState<FlavorId>(flavorOrder[0]!);
  const [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const wave = useRef<SVGSVGElement>(null);
  const scene = useRef<FlavorScene | null>(null);
  const drag = useRef<{ id: number; x: number } | null>(null);
  const latest = useRef(shown);
  const direction = useRef(1);

  useEffect(() => {
    if (reducedMotion) return;
    let cancelled = false;
    void import('./stage/FlavorScene').then(async ({ FlavorScene }) => {
      if (cancelled || !canvas.current) return;
      const stage = new FlavorScene(canvas.current);
      scene.current = stage;
      await stage.show(latest.current);
      if (cancelled) return;
      stage.start();
      setReady(true);
      for (const id of flavorOrder) await stage.prepare(id).catch(() => undefined);
    }).catch(() => { /* WebGL or a photo is unavailable: the still bottle stays in place. */ });
    return () => { cancelled = true; scene.current?.dispose(); scene.current = null; setReady(false); };
  }, [reducedMotion]);

  // A wall of the next sauce crosses the stage; everything changes while it covers the view.
  useEffect(() => {
    if (selected === latest.current) return;
    const swap = () => { latest.current = selected; setShown(selected); void scene.current?.show(selected).catch(() => setReady(false)); };
    if (reducedMotion || !wave.current) { swap(); return; }
    const element = wave.current;
    const side = direction.current;
    let stopped = false;
    let running: { stop: () => void } | null = null;
    void (async () => {
      await Promise.race([scene.current?.prepare(selected).catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 600))]);
      if (stopped) return;
      element.style.color = flavors[selected].sauce;
      element.style.visibility = 'visible';
      const cover = animate(element, { x: [`${side * 100}%`, '0%'] }, { duration: 0.5, ease: [0.6, 0, 0.7, 1] });
      running = cover;
      await cover;
      if (stopped) return;
      swap();
      const leave = animate(element, { x: ['0%', `${side * -100}%`] }, { duration: 0.62, ease: [0.2, 0, 0.3, 1] });
      running = leave;
      await leave;
      if (!stopped) element.style.visibility = 'hidden';
    })();
    return () => { stopped = true; running?.stop(); element.style.visibility = 'hidden'; };
  }, [selected, reducedMotion]);

  const pick = useCallback((id: FlavorId) => {
    direction.current = flavorOrder.indexOf(id) >= flavorOrder.indexOf(latest.current) ? 1 : -1;
    setSelected(id);
  }, []);
  const step = useCallback((by: number) => {
    direction.current = by;
    setSelected((id) => flavorOrder[(flavorOrder.indexOf(id) + by + flavorOrder.length) % flavorOrder.length]!);
  }, []);

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (event.pointerType === 'mouse') scene.current?.look((event.clientX - box.left) / box.width * 2 - 1, (event.clientY - box.top) / box.height * 2 - 1);
    if (drag.current?.id === event.pointerId) scene.current?.twist((event.clientX - drag.current.x) / 170);
  };
  const endDrag = (event: PointerEvent<HTMLElement>) => {
    if (drag.current?.id !== event.pointerId) return;
    const moved = event.clientX - drag.current.x;
    drag.current = null;
    scene.current?.twist(0);
    if (event.type === 'pointerup' && Math.abs(moved) > SWIPE) step(moved < 0 ? 1 : -1);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    step((event.key === 'ArrowRight') === (i18n.dir() === 'ltr') ? 1 : -1);
  };

  const flavor = flavors[shown];
  const product = choices.find(({ id }) => id === shown)?.product;
  const name = product ? localized(product.names, i18n.resolvedLanguage) : '';
  return (
    <section className="flavor-hero" aria-labelledby="hero-title" data-flavor={shown} data-ready={ready || undefined}
      style={{ '--flavor-bg': flavor.background, '--flavor-ink': flavor.ink, '--flavor-text': flavor.text, '--flavor-sauce': flavor.sauce } as CSSProperties}
      onPointerMove={onPointerMove}>
      <div className="flavor-stage" onPointerDown={(event) => { if (event.button === 0) { drag.current = { id: event.pointerId, x: event.clientX }; event.currentTarget.setPointerCapture(event.pointerId); } }} onPointerUp={endDrag} onPointerCancel={endDrag}>
        <GiantName value={t(`landing.flavors.${shown}`)} />
        <img className="flavor-still" src={bottleUrl(shown)} alt="" fetchPriority="high" draggable={false} />
        <canvas ref={canvas} aria-hidden="true" />
      </div>
      <svg ref={wave} className="flavor-wave" viewBox="0 0 1400 800" preserveAspectRatio="none" aria-hidden="true">
        <path fill="currentColor" d="M200 0C120 90 215 150 130 240S30 330 95 430 235 520 150 610 40 700 200 800H1200C1290 710 1180 650 1265 560S1380 470 1310 370 1170 280 1255 190 1360 100 1200 0Z" />
        <path fill="none" stroke="#fff" strokeOpacity=".32" strokeWidth="9" strokeLinecap="round" d="M176 70C122 130 236 168 160 262S62 340 122 424 258 526 178 622 92 700 168 760M1236 60C1330 116 1226 150 1284 206S1340 296 1282 380 1340 470 1238 566 1258 700 1222 752" />
      </svg>
      <div className="flavor-copy">
        <h1 id="hero-title">{t('landing.hero.headline')} {t('landing.hero.innovate')}</h1>
        <p>{t('landing.hero.description')}</p>
        <div className="hero-actions">
          <Link to="/products" className="flavor-link">{t('landing.hero.start')}</Link>
          <Link to="/lab" className="flavor-button"><FlaskConical size={19} aria-hidden="true" />{t('landing.hero.explore')}</Link>
        </div>
      </div>
      <div className="flavor-panel" role="group" aria-label={t('landing.picker.label')} onKeyDown={onKeyDown}>
        <p className="flavor-current" aria-live="polite">{name}</p>
        {product && <Link className="flavor-link" to={productLabPath(product)}>{t('landing.picker.mix')}<ArrowRight className="directional-icon" size={17} aria-hidden="true" /></Link>}
        <div className="flavor-picker">
          <button type="button" className="flavor-arrow" onClick={() => step(-1)} aria-label={t('landing.picker.previous')}><ChevronLeft className="directional-icon" size={20} aria-hidden="true" /></button>
          <div className="flavor-choices">
            {choices.map(({ id, product: choice }) => <button type="button" key={id} aria-pressed={id === selected} aria-label={localized(choice.names, i18n.resolvedLanguage)} onClick={() => pick(id)}><img src={bottleUrl(id)} alt="" draggable={false} /></button>)}
          </div>
          <button type="button" className="flavor-arrow" onClick={() => step(1)} aria-label={t('landing.picker.next')}><ChevronRight className="directional-icon" size={20} aria-hidden="true" /></button>
        </div>
      </div>
      <svg className="flavor-drip" viewBox="0 0 1440 90" preserveAspectRatio="none" aria-hidden="true"><path fill="currentColor" d="M0 0H1440V22C1395 22 1392 58 1362 58S1330 26 1290 26 1236 34 1222 62 1180 84 1166 58 1130 24 1080 24 1010 40 980 40 930 20 880 20 818 30 806 60 768 88 752 62 722 26 670 26 600 44 560 44 510 22 460 22 404 36 390 66 350 82 338 56 300 24 250 24 190 38 160 38 110 20 78 20 40 46 0 40Z" /></svg>
    </section>
  );
}
