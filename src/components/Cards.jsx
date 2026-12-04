import React, { useState } from 'react';
import { asset } from '../data.js';

function initials(name = '') {
  return name
    .replace(/^@/, '')
    .split(/[\s_.]+/)
    .filter((w) => /^[\p{L}\p{N}]/u.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

export function SampleBadge({ show }) {
  if (!show) return null;
  return <span className="sample-badge">SAMPLE</span>;
}

// First slide of every set: a news-carousel title card.
export function IntroCard({ slide, title }) {
  return (
    <div className="slide-surface intro-card">
      <span className="intro-eyebrow">Background</span>
      <h2 className="intro-title">{title}</h2>
      <p className="intro-text">{slide.body_text}</p>
      <span className="intro-swipe">Swipe →</span>
    </div>
  );
}

// Any non-market slide. Layout follows the filled fields:
//   author or handle -> a screenshot-style social post
//   outlet only      -> a news headline card, or a quote graphic if the text starts with a quotation mark
//   text only        -> a plain text card
export function PostCard({ slide }) {
  const hasAuthor = slide.author_name || slide.handle;
  const textLength = (slide.body_text || '').length;
  const longAt = slide.image_url ? 180 : 320; // posts with media get less room for text
  const sizeClass = textLength > 600 ? ' xlong' : textLength > longAt ? ' long' : '';
  const isQuote = /^["“]/.test(slide.body_text || '');
  if (!hasAuthor && slide.outlet && !isQuote) {
    return (
      <div className="slide-surface headline-card">
        <SampleBadge show={slide.is_synthetic} />
        <span className="headline-outlet">{slide.outlet}</span>
        <p className="headline-text">{slide.body_text}</p>
        {slide.image_url && <img className="post-media" src={asset(slide.image_url)} alt="" loading="lazy" />}
        <SourceLink slide={slide} />
      </div>
    );
  }
  if (!hasAuthor && slide.outlet) {
    return (
      <div className="slide-surface quote-card">
        <SampleBadge show={slide.is_synthetic} />
        <span className="quote-mark" aria-hidden="true">“</span>
        <p className="quote-text">{slide.body_text}</p>
        {slide.image_url && <img className="post-media" src={asset(slide.image_url)} alt="" loading="lazy" />}
        <span className="quote-outlet">{slide.outlet}</span>
        <SourceLink slide={slide} />
      </div>
    );
  }
  return (
    <div className="slide-surface post-surface">
      <SampleBadge show={slide.is_synthetic} />
      <div className="post-card">
        {hasAuthor && (
          <header className="post-head">
            <div className="avatar" aria-hidden="true">{initials(slide.author_name || slide.handle)}</div>
            <div className="who">
              {slide.author_name && <span className="name">{slide.author_name}</span>}
              <span className="handle">
                {slide.handle}
                {slide.handle && slide.outlet ? ' · ' : ''}
                {slide.outlet}
              </span>
            </div>
          </header>
        )}
        {slide.body_text && <p className={'post-text' + sizeClass}>{slide.body_text}</p>}
        {slide.image_url && <img className="post-media" src={asset(slide.image_url)} alt="" loading="lazy" />}
        <SourceLink slide={slide} />
      </div>
    </div>
  );
}

function SourceLink({ slide }) {
  if (!slide.source_url || slide.is_synthetic) return null;
  return (
    <a className="source" href={slide.source_url} target="_blank" rel="noreferrer">
      Source
    </a>
  );
}

// Market slide: the screenshot, fitted to the frame, tap to enlarge.
export function MarketCard({ slide, onEnlarge }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="slide-surface market-surface">
      <SampleBadge show={slide.is_synthetic} />
      <button
        className="market-img-btn"
        onClick={() => {
          setOpen(true);
          onEnlarge?.();
        }}
        aria-label="Enlarge market image"
      >
        <img src={asset(slide.image_url)} alt="Prediction market chart" />
      </button>
      {open && (
        <div className="lightbox" role="dialog" aria-label="Market image" onClick={() => setOpen(false)}>
          <img src={asset(slide.image_url)} alt="Prediction market chart, enlarged" />
          <span className="lightbox-close">Tap to close</span>
        </div>
      )}
    </div>
  );
}
