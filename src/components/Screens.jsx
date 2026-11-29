import React, { useEffect, useRef, useState } from 'react';
import { sliderSummary } from '../events.js';

// One answer screen per set, styled as a story with stickers:
//   1. the estimate: a slider sticker (0–100%), handle hidden until the first tap
//   2. familiarity: appears only after the estimate, asked retrospectively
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

  function submit() {
    const summary = {
      probability: prob,
      familiarity,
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
    <section className="story">
      <div className="story-progress" aria-label={`Story ${at + 1} of ${total}`}>
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={i < at ? 'bar done' : i === at ? 'bar now' : 'bar'} />
        ))}
      </div>

      <div className="story-body">
        <div className="sticker">
          <p className="sticker-q">{set.question_text}</p>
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
          <div className="sticker-scale">
            <span>0% · certainly not</span>
            <span>100% · certainly</span>
          </div>
          {!touched && <p className="sticker-hint">Tap or drag the line to answer</p>}
        </div>

        {touched && (
          <div className="sticker">
            <p className="sticker-q small">Before seeing these slides, how much did you know about this?</p>
            <div className="rating" role="radiogroup" aria-label="Familiarity from 0 to 10">
              {Array.from({ length: 11 }, (_, i) => (
                <button
                  key={i}
                  role="radio"
                  aria-checked={familiarity === i}
                  className={familiarity === i ? 'rating-btn on' : 'rating-btn'}
                  onClick={() => {
                    setFamiliarity(i);
                    logger?.log('familiarity_selected', { value: i });
                  }}
                >
                  {i}
                </button>
              ))}
            </div>
            <div className="sticker-scale">
              <span>Nothing</span>
              <span>A lot</span>
            </div>
          </div>
        )}
      </div>

      <div className="story-foot">
        {previewNote && <p className="story-note">{previewNote}</p>}
        <button className="story-next" disabled={!touched || familiarity === null} onClick={submit}>
          Next
        </button>
      </div>
    </section>
  );
}
