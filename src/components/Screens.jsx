import React, { useEffect, useRef, useState } from 'react';
import { sliderSummary } from '../events.js';
import { FEED_ACCOUNT } from './Carousel.jsx';

// Familiarity: "Nothing" plus five stars (0–5).
const FAMILIARITY_LABELS = ['Nothing', 'Very little', 'A little', 'Some', 'Quite a lot', 'A lot'];

function Star({ filled }) {
  return (
    <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
      <path
        d="M12 2.6l2.9 6 6.5.8-4.8 4.5 1.2 6.5L12 17.3l-5.8 3.1 1.2-6.5-4.8-4.5 6.5-.8L12 2.6Z"
        fill={filled ? 'var(--gold)' : 'none'}
        stroke={filled ? 'var(--gold)' : 'var(--star-empty)'}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// One answer screen per set, in this order:
//   1. the estimate (0–100% slider), handle hidden until the first tap
//   2. familiarity, asked retrospectively, shown only after the estimate
// Confidence is not asked; it is inferred later from timing and slider behavior.
export function AnswerScreen({ set, onNext, logger, previewNote, progress }) {
  const shownAt = useRef(performance.now());
  const firstTouchAt = useRef(null);
  const values = useRef([]);
  const [prob, setProb] = useState(50);
  const [touched, setTouched] = useState(false);
  const [familiarity, setFamiliarity] = useState(null);

  useEffect(() => {
    shownAt.current = performance.now();
    logger?.log('answer_screen_shown');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function onSlide(v) {
    if (!touched) {
      firstTouchAt.current = performance.now();
      logger?.log('slider_first_touch', { value: v });
    }
    values.current.push(v);
    setProb(v);
    setTouched(true);
  }

  function pickFamiliarity(v) {
    setFamiliarity(v);
    logger?.log('familiarity_selected', { value: v });
  }

  function submit() {
    const summary = {
      probability: prob,
      familiarity,
      familiarity_scale: '0-5',
      time_to_first_touch_ms: Math.round(firstTouchAt.current - shownAt.current),
      time_to_submit_ms: Math.round(performance.now() - shownAt.current),
      ...sliderSummary(values.current),
    };
    logger?.log('answer_submitted', summary);
    onNext(summary);
  }

  const total = progress?.total ?? 1;
  const at = progress?.index ?? 0;

  return (
    <section className="answer">
      <div className="pill answer-head">
        <span className="pill-account">
          <span className="mini-avatar" aria-hidden="true">rf</span>
          {FEED_ACCOUNT}
        </span>
        <span className="pill-divider" aria-hidden="true" />
        <span className="pill-dots" aria-hidden="true">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={i < at ? 'pdot done' : i === at ? 'pdot now' : 'pdot'} />
          ))}
        </span>
        <span className="pill-divider" aria-hidden="true" />
        <span className="pill-count">
          <strong>{at + 1}</strong> of {total}
        </span>
      </div>

      <div className="card">
        <p className="card-label">Your estimate</p>
        <p className="card-q">{set.question_text}</p>
        <div className="slider-wrap">
          {touched && (
            <span className="slider-bubble" style={{ left: `calc(${prob}% + ${14 - prob * 0.28}px)` }}>
              {prob}%
            </span>
          )}
          <input
            className={touched ? 'prob-slider' : 'prob-slider untouched'}
            type="range"
            min="0"
            max="100"
            step="1"
            value={prob}
            style={{ '--fill': touched ? `${prob}%` : '0%' }}
            onChange={(e) => onSlide(Number(e.target.value))}
            aria-label={`Chance that ${set.target_option} happens, in percent`}
          />
        </div>
        <div className="card-scale">
          <span>0% · certainly not</span>
          <span>100% · certainly</span>
        </div>
        {!touched && <p className="card-hint">Tap or drag the line to answer</p>}
      </div>

      {touched && (
        <div className="card">
          <p className="card-q small">Before seeing these slides, how much did you know about this?</p>
          <div className="pill rating-pill" role="radiogroup" aria-label="How much you knew, from nothing to a lot">
            <button
              role="radio"
              aria-checked={familiarity === 0}
              className={familiarity === 0 ? 'none-chip on' : 'none-chip'}
              onClick={() => pickFamiliarity(0)}
            >
              Nothing
            </button>
            <span className="pill-divider" aria-hidden="true" />
            <span className="stars">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  role="radio"
                  aria-checked={familiarity === n}
                  aria-label={FAMILIARITY_LABELS[n]}
                  className="star-btn"
                  onClick={() => pickFamiliarity(n)}
                >
                  <Star filled={familiarity !== null && familiarity >= n} />
                </button>
              ))}
            </span>
          </div>
          <p className="rating-label">{familiarity === null ? 'Tap to rate' : FAMILIARITY_LABELS[familiarity]}</p>
        </div>
      )}

      {previewNote && <p className="answer-note">{previewNote}</p>}
      <button className="answer-next" disabled={!touched || familiarity === null} onClick={submit}>
        Next
      </button>
    </section>
  );
}
