import {env, pipeline} from '@huggingface/transformers';

// The runtime is served by our own origin. Only public model weights and
// configuration are fetched. The worker never creates an inference request.
env.allowLocalModels=false;
env.allowRemoteModels=true;
const wasm=env.backends.onnx.wasm!;
wasm.numThreads=1;
wasm.wasmPaths={
    wasm:new URL('../../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm',import.meta.url).href,
    mjs:new URL('../../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.mjs',import.meta.url).href,
};
const revision='5332fcc35e32a33b86612b9a57a89be7906102b1';
const remote=env.remoteHost+'Xenova/whisper-tiny/resolve/'+revision+'/';
const fetchData=self.fetch.bind(self);
let loading=true;
self.fetch=(input,init)=>{
  const req=new Request(input,init);
  const url=new URL(req.url);
  if (!loading || req.method!=='GET' || (url.origin!==location.origin &&
    !(req.url.startsWith(remote) && /\.(json|onnx)$/.test(req.url)))) return Promise.reject(new Error());
  return fetchData(req,{credentials:'omit',referrerPolicy:'no-referrer'});
};
async function load(){
  const model=await pipeline('automatic-speech-recognition','Xenova/whisper-tiny',{dtype:'q8',device:'wasm',revision});
  loading=false;
  self.postMessage({ready:true});
  let queue=Promise.resolve();
  self.onmessage=({data})=>{
    queue=queue.then(async()=>{
      if(data.finish){self.postMessage({done:true});return;}
      const samples:Float32Array=data.samples;
      if(samples.length<4000 || !samples.some(x=>Math.abs(x)>.012))return;
      const result=await model(samples,{language:data.language,task:'transcribe',chunk_length_s:25,stride_length_s:4});
      self.postMessage({text:Array.isArray(result)?result.map(s=>s.text).join(' '):result.text});
    }).catch(()=>self.postMessage({error:true}));
  };
}
void load().catch(()=>self.postMessage({error:true}));
