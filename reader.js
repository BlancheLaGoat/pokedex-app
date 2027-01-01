// Chasse shiny : lecture du texte affiché dans la fenêtre du jeu (Tesseract, sur le PC, sans internet).
const path = require('path');
const { createWorker, PSM } = require('tesseract.js');

const LANG_PATH = path.join(path.dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int');

function createTextReader() {
  let worker = null; // promesse du lecteur, créé à la première image
  const start = () => createWorker('eng', 1, { langPath: LANG_PATH, cacheMethod: 'none', errorHandler: () => {} })
    .then(async (w) => { await w.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK }); return w; });
  return {
    async read(png) {
      if (!worker) { worker = start(); worker.catch(() => { worker = null; }); }
      return (await (await worker).recognize(Buffer.from(png))).data.text;
    },
    async stop() { const w = worker; worker = null; if (w) await (await w).terminate(); },
  };
}
module.exports = { createTextReader };
