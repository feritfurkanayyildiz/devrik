// Runs many small experiments on all cores. An experiment file exports `cases` and `trial(case, rnd)`.
//   node tools/scan.mjs tools/experiments/fork.mjs [trials]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { rng } from './rng.mjs';

if (isMainThread) {
  const file = pathToFileURL(resolve(process.argv[2])).href, trials = +(process.argv[3] || 8);
  const { cases } = await import(file);
  const jobs = [];
  cases.forEach((_, c) => { for (let t = 0; t < trials; t++) jobs.push([c, t]); });
  const good = cases.map(() => ({}));
  let nextJob = 0;
  const cores = Math.max(1, availableParallelism() - 2);
  await Promise.all(Array.from({ length: Math.min(cores, jobs.length) }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: file });
    const feed = () => { if (nextJob < jobs.length) w.postMessage(jobs[nextJob++]); else { w.terminate(); done(); } };
    w.on('message', ({ c, r }) => { for (const k in r) good[c][k] = (good[c][k] || 0) + (r[k] ? 1 : 0); feed(); });
    w.on('error', fail);
    feed();
  })));
  cases.forEach((c, i) => {
    const all = Object.values(good[i]).every((v) => v === trials);
    console.log(all ? 'ok ' : '   ', JSON.stringify(c).replace(/"/g, ''), Object.entries(good[i]).map(([k, v]) => `${k} ${v}`).join('  '), `/${trials}`);
  });
} else {
  const { cases, trial } = await import(workerData);
  parentPort.on('message', ([c, t]) => parentPort.postMessage({ c, r: trial(cases[c], rng(c * 1000 + t + 1)) }));
}
