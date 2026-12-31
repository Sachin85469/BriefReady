import {createWorker,OEM} from 'tesseract.js';
import type { LanguageCode } from '../i18n';

const languages={
  en:['eng',new URL('../../../node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',import.meta.url)],
  hi:['hin',new URL('../../../node_modules/@tesseract.js-data/hin/4.0.0_best_int/hin.traineddata.gz',import.meta.url)],
  mr:['mar',new URL('../../../node_modules/@tesseract.js-data/mar/4.0.0_best_int/mar.traineddata.gz',import.meta.url)],
} as const;

export async function readImage(file:File,language:LanguageCode,signal:AbortSignal) {
  signal.throwIfAborted();
  const photo=await createImageBitmap(file);
  try {
    signal.throwIfAborted();
    if (photo.width*photo.height>12_000_000) throw new RangeError();
    const [code,url]=languages[language];
    // Tesseract 7 uses the language code to open <code>.traineddata.
    // Some initialization failures are reported only to errorHandler.
    const worker=await new Promise<Awaited<ReturnType<typeof createWorker>>>((resolve,reject)=>{
      createWorker(code,OEM.LSTM_ONLY,{
        langPath:new URL('.',url).href,
        workerPath:new URL('../../../node_modules/tesseract.js/dist/worker.min.js',import.meta.url).href,
        corePath:new URL('../../../node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js',import.meta.url).href,
        cacheMethod:'none', workerBlobURL:false, errorHandler:reject,
      }).then(resolve,reject);
    });
    const stop=()=>{void worker.terminate();};
    try {
      signal.throwIfAborted();
      signal.addEventListener('abort',stop,{once:true});
      const canvas=document.createElement('canvas');
      canvas.width=photo.width;canvas.height=photo.height;
      const ctx=canvas.getContext('2d');
      if(!ctx)throw new Error();
      ctx.fillStyle='white';ctx.fillRect(0,0,photo.width,photo.height);
      ctx.drawImage(photo,0,0);
      return (await worker.recognize(canvas)).data.text.trim();
    } finally {
      signal.removeEventListener('abort',stop);
      stop();
    }
  } finally { photo.close(); }
}
