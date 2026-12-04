import React, { useEffect, useMemo, useState } from 'react';
import Carousel from './components/Carousel.jsx';
import { AnswerScreen } from './components/Screens.jsx';
import { createLogger } from './events.js';
import { CONDITIONS, ORDERS, assign, buildSlides, loadStories, mainMarket } from './data.js';
import PilotSession from './components/PilotSession.jsx';
import {savedSession,contentHash,retiredPilotLink,assertCollectionRelease} from './pilot.js';
import {resolveRelease} from './releases.js';
import {asset} from './data.js';

const params = new URLSearchParams(window.location.search);

function link(query) {
  if(params.get('draft'))query={...query,researcher:'preview',draft:params.get('draft')};
  return `${window.location.pathname}?${new URLSearchParams(query).toString()}`;
}

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [pilot, setPilot] = useState(null);

  useEffect(() => {
    async function load(config){
      const draft=params.get('draft');
      if(draft){
        if(!/^[a-f0-9]{40}$/.test(draft))throw Error('Invalid content preview link.');
        const base=`https://raw.githubusercontent.com/Ak1016-stack/BeHC/${draft}/public/`;
        const response=await fetch(base+'data/stories-v1.json');
        if(!response.ok)throw Error('This content preview is unavailable.');
        const candidate=await response.json();
        return {...candidate,sets:candidate.sets.map(set=>({...set,slides:set.slides.map(slide=>({...slide,image_url:slide.image_url?new URL(slide.image_url,base).href:''}))}))};
      }
      const latest=await loadStories();
      const preview=params.get('preview')||params.get('session')==='preview'||params.get('researcher')==='preview';
      if(!preview){
        if(retiredPilotLink(config))throw Error('This pilot test link has been retired. Please use the final participant invitation.');
        assertCollectionRelease(latest,await contentHash(latest),config);
      }
      return preview?latest:resolveRelease(latest,savedSession(config),async path=>{
        const response=await fetch(asset(path),{cache:'no-store'});
        if(!response.ok)throw Error('Unavailable study release');return response.json();
      });
    }
    fetch(import.meta.env.BASE_URL+'pilot-config.json',{cache:'no-store'})
      .then(r=>r.ok?r.json():{})
      .then(config=>{setPilot(config);return load(config);})
      .then(setData).catch(e=>setError(e.message));
  }, []);

  if (error) return <Shell><p className="error">{error}</p></Shell>;
  if (!data || !pilot) return <Shell><p>Loading…</p></Shell>;

  if (params.get('preview')) return <Preview data={data} />;
  if (params.get('session') === 'preview') return <SampleSession data={data} />;
  if (pilot.endpoint && !params.get('draft') && params.get('researcher') !== 'preview') return <Shell><PilotSession data={data} config={pilot}/></Shell>;
  return <Gallery data={data} />;
}

function Shell({ children, wide }) {
  return <main className={wide ? 'shell wide' : 'shell'}>{children}</main>;
}

// ---- Gallery: every set, in every condition, for the team to review ----
function Gallery({ data }) {
  return (
    <Shell wide>
      <h1>Market Cards Study</h1>
      <p className="meta">
        Data version {data.version} · generated {data.generated_at?.slice(0, 16).replace('T', ' ')} ·{' '}
        {data.production ? 'production build' : 'development build (sample content allowed)'}
      </p>
      <p>{params.get('draft')?'Reviewing a proposed content release. Nothing is recorded.':'Open any set in any condition. Nothing is recorded in preview.'}</p>
      <a className="primary inline" href={link({ session: 'preview', seed: Math.floor(Math.random() * 1e6) })}>
        Try a sample participant session
      </a>

      <ul className="set-list">
        {data.sets.map((set) => {
          const m = mainMarket(set);
          return (
            <li key={set.set_id} className="set-item">
              <div>
                <strong>{set.title}</strong> <span className="meta">({set.set_id})</span>
                <p className="meta">
                  {set.slides.filter((s) => !s.is_market).length} news ·{' '}
                  {set.slides.filter((s) => s.is_market).length} market · main market shows{' '}
                  {m?.shown_probability ?? '—'}% for {set.target_option}
                </p>
              </div>
              <div className="links">
                <a href={link({ preview: set.set_id, condition: 'full', order: 'news_first' })}>News + Kalshi · news first</a>
                <a href={link({ preview: set.set_id, condition: 'full', order: 'market_first' })}>News + Kalshi · Kalshi first</a>
                <a href={link({ preview: set.set_id, condition: 'news_only' })}>News only</a>
              </div>
            </li>
          );
        })}
      </ul>
    </Shell>
  );
}

// ---- Preview one set in one condition ----
function Preview({ data }) {
  const set = data.sets.find((s) => s.set_id === params.get('preview'));
  const condition = CONDITIONS.includes(params.get('condition')) ? params.get('condition') : 'full';
  const order = ORDERS.includes(params.get('order')) ? params.get('order') : 'news_first';
  const [step, setStep] = useState('carousel');
  const [last, setLast] = useState(null);
  const logger = useMemo(() => createLogger(), []);
  const slides = useMemo(() => (set ? buildSlides(set, condition, order) : []), [set, condition, order]);
  logger.setContext({ set_id: set?.set_id, condition, order });

  if (!set) return <Shell><p className="error">No set called “{params.get('preview')}”.</p><a href={link({})}>Back</a></Shell>;

  return (
    <Shell>
      <nav className="toolbar">
        <a href={link({})}>← All sets</a>
      </nav>
      {step === 'carousel' ? (
        <Carousel slides={slides} title={set.title} logger={logger} onFinish={() => setStep('question')} />
      ) : (
        <AnswerScreen
          set={set}
          logger={logger}
          previewNote="Preview: this answer is not recorded."
          onNext={(a) => { setLast(a); setStep('carousel'); }}
        />
      )}
      {last && <EventDebug answer={last} events={logger.events()} />}
    </Shell>
  );
}

// ---- Walk through a whole session as a participant would, without recording ----
function SampleSession({ data }) {
  const seed = Number(params.get('seed')) || 1;
  const plan = useMemo(() => assign(data.sets, seed), [data, seed]);
  const [i, setI] = useState(0);
  const [step, setStep] = useState('carousel');
  const [answers, setAnswers] = useState([]);
  const logger = useMemo(() => createLogger(), []);

  if (i >= plan.length) {
    return (
      <Shell>
        <h2>End of sample session</h2>
        <p>Seed {seed}. Nothing was recorded. This is what the session assigned and what you answered:</p>
        <table className="summary">
          <thead>
            <tr><th>Set</th><th>Condition</th><th>Order</th><th>Estimate</th><th>Familiarity</th><th>Answer time</th><th>Slider moves</th></tr>
          </thead>
          <tbody>
            {plan.map((p, k) => (
              <tr key={p.set_id}>
                <td>{p.set_id}</td>
                <td>{p.condition}</td>
                <td>{p.condition === 'full' ? p.order : '—'}</td>
                <td>{answers[k]?.probability != null ? `${answers[k].probability}%` : '—'}</td>
                <td>{answers[k]?.familiarity ?? '—'}</td>
                <td>{answers[k] ? `${(answers[k].time_to_submit_ms / 1000).toFixed(1)}s` : '—'}</td>
                <td>{answers[k]?.slider_changes ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="meta">{logger.events().length} interaction events logged (not saved in preview).</p>
        <a className="primary inline" href={link({})}>Back to all sets</a>
      </Shell>
    );
  }

  const p = plan[i];
  const set = data.sets.find((s) => s.set_id === p.set_id);
  logger.setContext({ set_id: p.set_id, condition: p.condition, order: p.order, position: i });
  const save = (patch) =>
    setAnswers((prev) => {
      const next = [...prev];
      next[i] = { ...next[i], ...patch };
      return next;
    });

  return (
    <Shell>
      <nav className="toolbar">
        <span className="meta">Post {i + 1} of {plan.length}</span>
      </nav>
      {step === 'carousel' && (
        <Carousel key={`c-${i}`} slides={buildSlides(set, p.condition, p.order)} title={set.title} logger={logger} onFinish={() => setStep('question')} />
      )}
      {step === 'question' && (
        <AnswerScreen
          key={`q-${i}`}
          set={set}
          logger={logger}
          onNext={(a) => { save(a); setStep('carousel'); setI(i + 1); }}
        />
      )}
    </Shell>
  );
}

// Preview-only panel: what the study would record for the answer just given.
function EventDebug({ answer, events }) {
  const dwell = {};
  for (const e of events) if (e.type === 'slide_leave') dwell[e.slide_id] = (dwell[e.slide_id] || 0) + e.dwell_ms;
  return (
    <details className="debug">
      <summary>What would be recorded (preview only)</summary>
      <ul>
        <li>Estimate: {answer.probability}% · familiarity: {answer.familiarity} of 5 stars</li>
        <li>Time to first touch: {(answer.time_to_first_touch_ms / 1000).toFixed(1)}s · time to submit: {(answer.time_to_submit_ms / 1000).toFixed(1)}s</li>
        <li>Adjustments after first touch: {answer.slider_changes} · distance: {answer.slider_path} points · reversals: {answer.slider_reversals}</li>
        <li>Back swipes: {events.filter((e) => e.type === 'swipe_back').length} · market enlarged: {events.filter((e) => e.type === 'market_enlarged').length}×</li>
        {Object.entries(dwell).map(([id, ms]) => <li key={id}>Time on {id}: {(ms / 1000).toFixed(1)}s</li>)}
      </ul>
    </details>
  );
}
