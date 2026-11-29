import React, { useEffect, useRef, useState } from 'react';
import { sliderSummary } from '../events.js';

// One answer screen per set, in this order:
//   1. the estimate (0–100%), so nothing else on the screen can sway it
//   2. familiarity, asked retrospectively ("before seeing these slides"), shown only after the estimate
// Confidence is not asked; it is inferred later from timing and slider behavior.
export function AnswerScreen({ set, onNext, logger, previewNote }) {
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
    const now = performance.now();
    const summary = {
      probability: prob,
      familiarity,
      time_to_first_touch_ms: Math.round(firstTouchAt.current - shownAt.current),
      time_to_submit_ms: Math.round(now - shownAt.current),
      ...sliderSummary(values.current),
    };
    logger?.log('answer_submitted', summary);
    onNext(summary);
  }

  return (
    <section className="screen">
      <p className="eyebrow">Your estimate</p>
      <h2>{set.question_text}</h2>
      <div className={touched ? 'prob-readout' : 'prob-readout empty'} aria-live="polite">
        {touched ? `${prob}%` : 'Tap or drag on the line to answer'}
      </div>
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
      <div className="scale-labels">
        <span>0% — certainly not</span>
        <span>100% — certainly</span>
      </div>

      {touched && (
        <div className="followup">
          <p className="sub-q">Before seeing these slides, how much did you know about this?</p>
          <div className="scale" role="radiogroup" aria-label="Familiarity from 0 to 10">
            {Array.from({ length: 11 }, (_, i) => (
              <button
                key={i}
                role="radio"
                aria-checked={familiarity === i}
                className={familiarity === i ? 'scale-btn on' : 'scale-btn'}
                onClick={() => {
                  setFamiliarity(i);
                  logger?.log('familiarity_selected', { value: i });
                }}
              >
                {i}
              </button>
            ))}
          </div>
          <div className="scale-labels">
            <span>Nothing</span>
            <span>A lot</span>
          </div>
        </div>
      )}

      {previewNote && <p className="hint">{previewNote}</p>}
      <button className="primary" disabled={!touched || familiarity === null} onClick={submit}>
        Next
      </button>
    </section>
  );
}
