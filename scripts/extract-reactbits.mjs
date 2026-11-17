#!/usr/bin/env node
/**
 * Extracts the React Bits components shipped as markdown prompts in
 * `ui prompts/` into real .jsx + .css files under src/components/reactbits.
 *
 * Idempotent: re-running overwrites the extracted files from the prompts,
 * which remain the source of truth.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'src', 'components', 'reactbits');

const components = [
  { file: 'the second brainui.md', name: 'Galaxy' },
  { file: 'static ui.md', name: 'MagicBento' },
  { file: 'dockui.md', name: 'Dock' },
  { file: 'branchmenu.md', name: 'BranchedMenu' },
  { file: 'prompt bar to interact with second brain.md', name: 'PromptBar' }
];

const pick = (text, label, lang) => {
  const marker = `### ${label}`;
  const at = text.indexOf(marker);
  if (at < 0) throw new Error(`Missing ${marker}`);
  const fence = '```' + lang;
  const start = text.indexOf(fence, at);
  if (start < 0) throw new Error(`Missing ${fence} after ${marker}`);
  const bodyStart = text.indexOf('\n', start) + 1;
  const end = text.indexOf('```', bodyStart);
  if (end < 0) throw new Error(`Unclosed ${lang} block after ${marker}`);
  return text.slice(bodyStart, end).trimEnd() + '\n';
};

await mkdir(outDir, { recursive: true });

for (const component of components) {
  const source = await readFile(path.join(root, 'ui prompts', component.file), 'utf8');
  const jsx = pick(source, 'Full Component Source', 'jsx').replace(
    /import '\.\/[\w.-]+\.css';/,
    `import './${component.name}.css';`
  );
  const css = pick(source, 'Component CSS', 'css');
  await writeFile(path.join(outDir, `${component.name}.jsx`), jsx);
  await writeFile(path.join(outDir, `${component.name}.css`), css);
  console.log(
    `extracted ${component.name}.jsx (${jsx.split('\n').length} lines) + ${component.name}.css (${css.split('\n').length} lines)`
  );
}
