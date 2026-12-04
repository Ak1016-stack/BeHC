import {readFile,writeFile} from 'node:fs/promises';
import {contentDigest} from './content-lib.mjs';
const data=JSON.parse(await readFile('public/data/stories-v1.json','utf8'));
const config=JSON.parse(await readFile('public/pilot-config.json','utf8'));
const sha=process.env.CONTENT_COMMIT;
const safe=s=>String(s).replace(/[<>|\r\n]/g,' ');
const rows=data.sets.map(s=>`| ${safe(s.set_id)} | ${safe(s.title)} | ${s.slides.filter(s=>!s.is_market).length} | ${s.slides.filter(s=>s.is_market).length} |`).join('\n');
const text=`${data.team_test?'**Team-test release. Missing source links may remain. Filter this content version out of the main study analysis.**\n\n':''}Publish the active, explicitly approved events from the shared authoring sheet. Inactive, draft and unapproved rows are excluded. This changes the content snapshot and immutable image copies; participant response code and collector configuration are unchanged.\n\n${sha?`[Open the candidate preview — no responses recorded](https://ak1016-stack.github.io/BeHC/?researcher=preview&draft=${sha})\n\n`:''}| Event | Title | News | Markets |\n| --- | --- | --- | --- |\n${rows}\n\nContent version: \`${data.version}\`\n\nContent SHA-256: \`${contentDigest(data)}\`\n\nCollection cutoff remains **${config.closes_at}**. Extending recruitment requires changing both the client cutoff and the collector's CLOSES_AT property.\n\nValidation: active, approved production export, collector and release tests, archive/image integrity check and frontend build. Existing participants resume their original archived release. Merging this PR publishes the new snapshot for new participants.\n`;
await writeFile(process.argv[2]||'/tmp/behc-content-summary.md',text);
