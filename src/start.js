/** During development the worker is a module file. The build replaces this with code from inside the page. */
export const startWorker = () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
