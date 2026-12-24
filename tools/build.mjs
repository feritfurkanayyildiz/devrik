// Puts the whole page into one file: node tools/build.mjs -> dist/index.html
// No bundler: every module becomes a function that returns its exports.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const src = (name) => readFile(new URL(`../src/${name}`, import.meta.url), 'utf8');
const IMPORT = /^import \{([^}]*)\} from '\.\/([\w-]+)\.js';\r?\n/gm;
const EXPORT = /^export (?=(?:async )?(?:const|function|class) (\w+))/gm;

/** All modules below `entry`, the ones without needs first. */
async function collect(entry, replace = {}, seen = new Map()) {
  if (seen.has(entry)) return seen;
  const code = replace[entry] ?? await src(entry + '.js'), needs = [...code.matchAll(IMPORT)].map((m) => m[2]);
  for (const n of needs) await collect(n, replace, seen);
  seen.set(entry, code);
  return seen;
}
function join(modules) {
  return [...modules].map(([name, code]) => {
    const names = [...code.matchAll(EXPORT)].map((m) => m[1]);
    const body = code.replace(IMPORT, (_, list, from) => `const {${list.replace(/ as /g, ': ')}} = $${from};\n`).replace(EXPORT, '');
    if (/^\s*(import|export)\b/m.test(body)) throw new Error(`${name}: an import or export this build does not understand`);
    return `const $${name} = (() => {\n${body}\nreturn { ${names.join(', ')} };\n})();`;
  }).join('\n');
}
/** Keeps code from ending the script element it sits in. */
const inScript = (code) => code.replace(/<\/(script)/gi, '<\\/$1');

const worker = join(await collect('worker'));
const start = "export const startWorker = () => new Worker(URL.createObjectURL(new Blob([document.getElementById('worker').textContent], { type: 'text/javascript' })));";
const app = join(await collect('app', { start }));
let html = await src('index.html');
const put = (what, by) => { if (!html.includes(what)) throw new Error(`index.html has no ${what}`); html = html.replace(what, () => by); };
put('<link rel="stylesheet" href="style.css">', `<style>\n${await src('style.css')}</style>`);
put('<script type="module" src="app.js"></script>', `<script type="text/plain" id="worker">\n${inScript(worker)}\n</script>\n<script type="module">\n${inScript(app)}\n</script>`);

const out = new URL('../dist/', import.meta.url);
await mkdir(out, { recursive: true });
await writeFile(new URL('index.html', out), html);
console.log(`${fileURLToPath(new URL('index.html', out))}  ${(html.length / 1024).toFixed(0)} KB`);
