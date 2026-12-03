// Interaction logger. In preview it only keeps events in memory; when response collection
// is added, the same events are sent to the response store in small batches.
//
// Every event: { type, t (ms since session start), at (ISO time), set_id, ...details }

export function createLogger({initialEvents=[],onEvent}={}) {
  const start = performance.now();
  const events = [...initialEvents];
  let context = {};

  return {
    setContext(c) {
      context = { ...c };
    },
    log(type, details = {}) {
      events.push({
        type,
        t: Math.round(performance.now() - start),
        at: new Date().toISOString(),
        ...context,
        ...details,
      });
      onEvent?.(events);
    },
    events: () => events,
  };
}

// Summarize the slider's movement for one answer: a behavioral proxy for uncertainty.
export function sliderSummary(values) {
  let path = 0;
  let reversals = 0;
  let lastDir = 0;
  for (let i = 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    if (d === 0) continue;
    path += Math.abs(d);
    const dir = Math.sign(d);
    if (lastDir && dir !== lastDir) reversals++;
    lastDir = dir;
  }
  return { slider_changes: Math.max(0, values.length - 1), slider_path: path, slider_reversals: reversals };
}
