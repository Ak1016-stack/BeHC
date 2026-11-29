import React, { useState } from 'react';
import { asset } from '../data.js';

function initials(name = '') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

export function SampleBadge({ show }) {
  if (!show) return null;
  return <span className="sample-badge">SAMPLE</span>;
}

// Context card shown first in every condition.
export function IntroCard({ slide, title }) {
  return (
    <article className="card intro-card">
      <p className="eyebrow">Background</p>
      <h2>{title}</h2>
      <p className="intro-text">{slide.body_text}</p>
      <p className="hint">Swipe to continue →</p>
    </article>
  );
}

// Any non-market slide. It shows whichever fields are filled:
// text only (context), author + text (a post), image + text (a still frame), outlet + text (a quote).
export function PostCard({ slide }) {
  const hasAuthor = slide.author_name || slide.handle;
  return (
    <article className="card post-card">
      <SampleBadge show={slide.is_synthetic} />
      {(hasAuthor || slide.outlet) && (
        <header className="post-head">
          {hasAuthor && <div className="avatar" aria-hidden="true">{initials(slide.author_name || slide.handle)}</div>}
          <div className="who">
            {slide.author_name && <span className="name">{slide.author_name}</span>}
            {slide.handle && <span className="handle">{slide.handle}</span>}
            {!hasAuthor && slide.outlet && <span className="name">{slide.outlet}</span>}
          </div>
          {hasAuthor && slide.outlet && <span className="outlet">{slide.outlet}</span>}
        </header>
      )}
      {slide.body_text && <p className="post-text">{slide.body_text}</p>}
      {slide.image_url && (
        <img className="post-media" src={asset(slide.image_url)} alt="" loading="lazy" />
      )}
      {slide.source_url && !slide.is_synthetic && (
        <a className="source" href={slide.source_url} target="_blank" rel="noreferrer">
          Source
        </a>
      )}
    </article>
  );
}

// Market slide: the screenshot, full width, tap to enlarge.
export function MarketCard({ slide, onEnlarge }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="card market-card">
      <SampleBadge show={slide.is_synthetic} />
      <button className="market-img-btn" onClick={() => { setOpen(true); onEnlarge?.(); }} aria-label="Enlarge market image">
        <img src={asset(slide.image_url)} alt="Prediction market chart" />
      </button>
      {slide.as_of && <p className="as-of">Captured {slide.as_of}</p>}
      {open && (
        <div className="lightbox" role="dialog" aria-label="Market image" onClick={() => setOpen(false)}>
          <img src={asset(slide.image_url)} alt="Prediction market chart, enlarged" />
          <span className="lightbox-close">Tap to close</span>
        </div>
      )}
    </article>
  );
}
