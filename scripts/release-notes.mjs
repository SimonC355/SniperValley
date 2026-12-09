#!/usr/bin/env node
// Release title and notes for a version (used by .github/workflows/build.yml):
//   node scripts/release-notes.mjs 5.3.0 0.3.1   writes notes.md and prints the title
// The title is "SniperValley 5.3.0", plus the name after the version in CHANGELOG.md's heading
// ("## 5.3.0 – Photoreal maps and snipers"); that section is listed in the notes. The second
// argument is the last released version (optional): the sections between the two in
// CHANGELOG.md, versions that were never released on their own, follow it.
import fs from 'node:fs';

const [version, last] = process.argv.slice(2);
if (!version) { console.error('usage: node scripts/release-notes.mjs <version> [<last released version>]'); process.exit(1); }

let title = `SniperValley ${version}`;
let changes = '';
const between = [];
try {
  const lines = fs.readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8').split(/\r?\n/);
  const heading = (l, v) => l === `## ${v}` || l.startsWith(`## ${v} `);
  // the section that starts at line i: [its body, the line after it]
  const section = (i) => {
    let j = i + 1;
    while (j < lines.length && !lines[j].startsWith('## ')) j++;
    return [lines.slice(i + 1, j).join('\n').trim(), j];
  };
  const i = lines.findIndex((l) => heading(l, version));
  if (i >= 0) {
    const name = lines[i].slice(3 + version.length).replace(/^\s*[–—-]\s*/, '').trim();
    if (name) title += ` – ${name}`;
    let j;
    [changes, j] = section(i);
    // the versions after it, down to the last release (only if that is in the changelog)
    if (last && last !== version && lines.slice(j).some((l) => heading(l, last))) {
      while (j < lines.length && !heading(lines[j], last)) {
        const [body, next] = section(j);
        between.push(`### ${lines[j].slice(3).trim()}`, '', body.replace(/^###/gm, '####'), '');
        j = next;
      }
    }
  }
} catch { /* no changelog: the notes without a list of changes */ }

const notes = [
  '**Windows:** download `SniperValley-windows-x64.zip` below, unzip it and start `SniperValley.exe`.',
  '',
  'The program is not code-signed. To start it without a warning: right-click the zip, choose **Properties**, tick **Unblock** and click **OK** before you unzip it. Otherwise Windows shows *Windows protected your PC* the first time: click **More info**, then **Run anyway**.',
  '',
  'Multiplayer: one player clicks HOST GAME. Friends online join with the Steam code it shows (or Join Game in Steam\'s friends list; Steam must be running), friends on the same network with the IP address it shows.',
];
if (changes) notes.push('', "## What's new", '', changes);
if (between.length) {
  notes.push('', `## Also new since ${last}`, '', 'These versions were never released on their own, so they come with this one.', '', ...between);
  while (notes[notes.length - 1] === '') notes.pop();
}
fs.writeFileSync('notes.md', `${notes.join('\n')}\n`);
console.log(title);
