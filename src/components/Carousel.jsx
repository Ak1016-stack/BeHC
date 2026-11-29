import React, { useEffect, useRef, useState } from 'react';
import { IntroCard, MarketCard, PostCard } from './Cards.jsx';

// Instagram-style carousel: native swipe (CSS scroll-snap), dots, and arrows for desktop.
// Logs: slide_enter / slide_leave (with dwell time), back swipes, image enlargements,
// and which slide was on screen when the participant chose to continue.
export default function Carousel({ slides, title, logger, onFinish, finishLabel = 'Continue' }) {
  const track = useRef(null);
  const [index, setIndex] = useState(0);
  const [maxSeen, setMaxSeen] = useState(0);
  const enteredAt = useRef(performance.now());
  const current = useRef(0);

  const meta = (i) => ({
    slide_id: slides[i]?.slide_id,
    slide_index: i,
    slide_kind: slides[i]?.kind,
  });

  useEffect(() => {
    setIndex(0);
    setMaxSeen(0);
    current.current = 0;
    enteredAt.current = performance.now();
    if (track.current) track.current.scrollTo({ left: 0 });
    logger?.log('slide_enter', meta(0));
  }, [slides]); // eslint-disable-line react-hooks/exhaustive-deps

  function moveTo(i) {
    const prev = current.current;
    if (i === prev) return;
    const now = performance.now();
    logger?.log('slide_leave', { ...meta(prev), dwell_ms: Math.round(now - enteredAt.current) });
    if (i < prev) logger?.log('swipe_back', { from_index: prev, to_index: i });
    logger?.log('slide_enter', meta(i));
    enteredAt.current = now;
    current.current = i;
    setIndex(i);
    setMaxSeen((m) => Math.max(m, i));
  }

  function onScroll() {
    const el = track.current;
    if (!el) return;
    moveTo(Math.round(el.scrollLeft / el.clientWidth));
  }

  function go(i) {
    const el = track.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(slides.length - 1, i));
    el.scrollTo({ left: clamped * el.clientWidth, behavior: 'smooth' });
  }

  function finish() {
    logger?.log('slide_leave', { ...meta(index), dwell_ms: Math.round(performance.now() - enteredAt.current) });
    logger?.log('carousel_finished', { last_slide_id: slides[index]?.slide_id, last_slide_kind: slides[index]?.kind });
    onFinish();
  }

  const allSeen = maxSeen >= slides.length - 1;

  return (
    <div className="carousel">
      <div className="track" ref={track} onScroll={onScroll}>
        {slides.map((s, i) => (
          <div className="slide" key={s.slide_id}>
            {s.kind === 'intro' && <IntroCard slide={s} title={title} />}
            {s.kind === 'post' && <PostCard slide={s} />}
            {s.kind === 'market' && (
              <MarketCard slide={s} onEnlarge={() => logger?.log('market_enlarged', meta(i))} />
            )}
          </div>
        ))}
      </div>

      <button className="arrow left" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous slide">
        ‹
      </button>
      <button className="arrow right" onClick={() => go(index + 1)} disabled={index === slides.length - 1} aria-label="Next slide">
        ›
      </button>

      <div className="dots" aria-hidden="true">
        {slides.map((s, i) => (
          <span key={s.slide_id} className={i === index ? 'dot active' : 'dot'} />
        ))}
      </div>

      {onFinish && (
        <button className="primary finish" onClick={finish} disabled={!allSeen}>
          {allSeen ? finishLabel : `Swipe through all ${slides.length} slides`}
        </button>
      )}
    </div>
  );
}
