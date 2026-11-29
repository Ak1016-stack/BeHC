import React, { useEffect, useRef, useState } from 'react';
import { sliderSummary } from '../events.js';

// Familiarity: one to five stars (1–5). There is no zero option.
const FAMILIARITY_LABELS = [null, 'Nothing', 'A little', 'Some', 'Quite a lot', 'A lot'];
const DOUBLE_TAP_MS = 400;

function Star({ filled }) {
  return (
    <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">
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
// A single tap on a star selects it; a double tap on a star confirms and moves on.
// Confidence is not asked; it is inferred later from timing and slider behavior.
export function AnswerScreen({ set, onNext, logger, previewNote }) {
  const shownAt = useRef(performance.now());
  const firstTouchAt = useRef(null);
  const values = useRef([]);
  const lastTap = useRef({ star: null, at: 0 });
  const done = useRef(false);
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

  function tapStar(n) {
    if (done.current) return;
    const now = performance.now();
    const isDouble = lastTap.current.star === n && now - lastTap.current.at < DOUBLE_TAP_MS;
    lastTap.current = { star: n, at: now };
    if (isDouble) {
      logger?.log('familiarity_confirmed', { value: n });
      submit(n);
      return;
    }
    setFamiliarity(n);
    logger?.log('familiarity_selected', { value: n });
  }

  function submit(fam) {
    done.current = true;
    const summary = {
      probability: prob,
      familiarity: fam,
      familiarity_scale: '1-5',
      time_to_first_touch_ms: Math.round(firstTouchAt.current - shownAt.current),
      time_to_submit_ms: Math.round(performance.now() - shownAt.current),
      ...sliderSummary(values.current),
    };
    logger?.log('answer_submitted', summary);
    onNext(summary);
  }

  return (
    <section className="answer">
      <div className="card">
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
          <div className="rating-box" role="radiogroup" aria-label="How much you knew, from nothing to a lot">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                role="radio"
                aria-checked={familiarity === n}
                aria-label={`${n} of 5: ${FAMILIARITY_LABELS[n]}`}
                className="star-btn"
                onClick={() => tapStar(n)}
              >
                <Star filled={familiarity !== null && familiarity >= n} />
              </button>
            ))}
          </div>
          <p className="rating-label">
            {familiarity === null ? 'Tap a star to choose' : FAMILIARITY_LABELS[familiarity]}
          </p>
          <p className="card-hint">{familiarity === null ? '1 star = nothing · 5 stars = a lot' : 'Double-tap a star to confirm'}</p>
        </div>
      )}

      {previewNote && <p className="answer-note">{previewNote}</p>}
    </section>
  );
}
