import React, { useEffect, useRef, useState } from 'react';
import {createSlideTimer} from '../slide-timer.js';
import { IntroCard, MarketCard, PostCard } from './Cards.jsx';

const Icon = {
  heart: (
    <path d="M16.8 3.5c-2 0-3.6 1-4.8 2.7C10.8 4.5 9.2 3.5 7.2 3.5 4.3 3.5 2 5.9 2 8.9c0 5.3 8.1 11 10 11.6 1.9-.6 10-6.3 10-11.6 0-3-2.3-5.4-5.2-5.4Z" />
  ),
  comment: <path d="M20.7 16.3A9.5 9.5 0 1 0 17 20.3L21.5 21.5l-.8-5.2Z" />,
  send: (
    <>
      <path d="M22 3 9.2 10.1" />
      <path d="M22 3 15 21l-5.8-10.9L2 6.6 22 3Z" />
    </>
  ),
  save: <path d="M19 21l-7-5.5L5 21V3h14v18Z" />,
};

function Svg({ name }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      {Icon[name]}
    </svg>
  );
}

// Feed-style carousel post: swipeable media (CSS scroll-snap),
// slide counter, dots, decorative action icons (no counts) and a caption.
// Logs slide_enter / slide_leave (with dwell time), back swipes, image enlargements,
// and which slide was on screen when the participant chose to continue.
export default function Carousel({ slides, title, logger, onFinish, finishLabel = 'Continue' }) {
  const track = useRef(null);
  const [index, setIndex] = useState(0);
  const [seen, setSeen] = useState(()=>new Set([0]));
  const timing = useRef(null);
  const current = useRef(0);

  const meta = (i) => ({ slide_id: slides[i]?.slide_id, slide_index: i, slide_kind: slides[i]?.kind });

  useEffect(() => {
    setIndex(0);
    setSeen(new Set([0]));
    current.current = 0;
    if (track.current) track.current.scrollTo({ left: 0 });
    const timer=createSlideTimer({slides,logger:logger?.scope?.()||logger});timing.current=timer;
    const visible=()=>document.visibilityState==='visible'&&document.hasFocus();
    const sync=()=>timer.setActive(visible(),'visibility_or_focus');
    const hide=()=>timer.setActive(false,'pagehide');
    timer.start(visible());
    document.addEventListener('visibilitychange',sync);window.addEventListener('focus',sync);window.addEventListener('blur',sync);window.addEventListener('pagehide',hide);window.addEventListener('pageshow',sync);
    const interval=setInterval(()=>timer.checkpoint(),5000);
    return ()=>{clearInterval(interval);document.removeEventListener('visibilitychange',sync);window.removeEventListener('focus',sync);window.removeEventListener('blur',sync);window.removeEventListener('pagehide',hide);window.removeEventListener('pageshow',sync);timer.dispose();};
  }, [slides]); // eslint-disable-line react-hooks/exhaustive-deps

  function moveTo(i) {
    const prev = current.current;
    if (i === prev) return;
    timing.current?.moveTo(i);
    current.current = i;
    setIndex(i);
    setSeen(s=>new Set([...s,i]));
  }

  function onScroll() {
    const el = track.current;
    if (el) moveTo(Math.round(el.scrollLeft / el.clientWidth));
  }

  function go(i) {
    const el = track.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(slides.length - 1, i));
    el.scrollTo({ left: clamped * el.clientWidth, behavior: 'smooth' });
  }

  function finish() {
    timing.current?.finish();
    onFinish();
  }

  const allSeen = seen.size === slides.length;

  return (
    <article className="ig-post">
      <div className="ig-media">
        <div className="track" ref={track} onScroll={onScroll}>
          {slides.map((s, i) => (
            <div className="slide" key={s.slide_id}>
              {s.kind === 'intro' && <IntroCard slide={s} title={title} />}
              {s.kind === 'post' && <PostCard slide={s} />}
              {s.kind === 'market' && <MarketCard slide={s} onEnlarge={() => logger?.log('market_enlarged', meta(i))} />}
            </div>
          ))}
        </div>
        <span className="ig-counter">{index + 1}/{slides.length}</span>
        {index > 0 && (
          <button className="ig-arrow left" onClick={() => go(index - 1)} aria-label="Previous slide">‹</button>
        )}
        {index < slides.length - 1 && (
          <button className="ig-arrow right" onClick={() => go(index + 1)} aria-label="Next slide">›</button>
        )}
      </div>

      <div className="ig-actions">
        <div className="ig-icons left">
          <Svg name="heart" />
          <Svg name="comment" />
          <Svg name="send" />
        </div>
        <div className="ig-dots" aria-hidden="true">
          {slides.map((s, i) => (
            <span key={s.slide_id} className={i === index ? 'ig-dot active' : 'ig-dot'} />
          ))}
        </div>
        <div className="ig-icons right">
          <Svg name="save" />
        </div>
      </div>

      <p className="ig-caption">
        {title}
      </p>

      {onFinish && (
        <div className="ig-footer">
          <button className="ig-button" onClick={finish} disabled={!allSeen}>
            {allSeen ? finishLabel : `Swipe through all ${slides.length} slides`}
          </button>
        </div>
      )}
    </article>
  );
}
