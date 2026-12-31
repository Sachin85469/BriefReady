import type {LanguageCode} from '../i18n';

async function samples(file:Blob) {
  const decoder=new OfflineAudioContext(1,1,16000);
  const decoded=await decoder.decodeAudioData(await file.arrayBuffer());
  if (decoded.duration>90) throw new RangeError();
  const output=new Float32Array(decoded.length);
  for(let c=0;c<decoded.numberOfChannels;c++){
    const channel=decoded.getChannelData(c);
    for(let i=0;i<output.length;i++)output[i]!+=channel[i]!/decoded.numberOfChannels;
  }
  return output;
}

type Callbacks={
  update:(text:string)=>void;
  progress:(stage:'loading'|'listening'|'analysing')=>void;
  stopRef:{current:(()=>void)|null};
};

export async function transcribe(file:File|null,lang:LanguageCode,signal:AbortSignal,cb:Callbacks){
  const input=file ? await samples(file) : null;
  signal.throwIfAborted();
  const worker=new Worker(new URL('./speech.worker.ts',import.meta.url),{type:'module'});
  let stream:MediaStream|undefined, recorder:MediaRecorder|undefined;
  let slice:number|undefined, limit:number|undefined;
  const language={en:'english',hi:'hindi',mr:'marathi'}[lang];
  let ended=false;
  const release=()=>{
    ended=true;
    cb.stopRef.current=null;
    clearTimeout(slice);clearTimeout(limit);
    if(recorder?.state==='recording')recorder.stop();
    stream?.getTracks().forEach(track=>track.stop());
  };
  try {
    await new Promise<void>((resolve,reject)=>{
      const abort=()=>reject(signal.reason);
      signal.addEventListener('abort',abort,{once:true});
      const process=(chunk:Float32Array)=>worker.postMessage({language,samples:chunk},[chunk.buffer]);
      let queue=Promise.resolve();
      // Independent clips keep every audio buffer decodable. The microphone
      // is closed on Stop, cancellation, device failure or component unmount.
      const capture=()=>{
        if(signal.aborted || ended || !stream)return;
        const active=new MediaRecorder(stream);
        recorder=active;
        active.onerror=()=>reject(new Error());
        active.ondataavailable=e=>{
          queue=queue.then(async()=>{
            if(!e.data.size || signal.aborted)return;
            const data=await samples(e.data);
            if(!signal.aborted)process(data);
          }).catch(reject);
        };
        active.onstop=()=>{
          if(signal.aborted)return;
          if(ended)void queue.then(()=>worker.postMessage({finish:true}));
          else try{capture();}catch(error){reject(error);}
        };
        active.start();
        slice=window.setTimeout(()=>{if(active.state==='recording')active.stop();},12000);
      };
      const finish=()=>{
        if(ended)return;
        release();
        cb.progress('analysing');
      };
      worker.onerror=()=>reject(new Error());
      worker.onmessage=async({data})=>{
        if(signal.aborted)return;
        if(data.error)return reject(new Error());
        if(data.done)return resolve();
        if(data.text)cb.update(data.text.trim());
        if(!data.ready)return;
        if(input){
          cb.progress('analysing');
          process(input);
          worker.postMessage({finish:true});
          return;
        }
        try{
          stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
          if(signal.aborted || ended || document.hidden){release();reject(new Error());return;}
          stream.getAudioTracks().forEach(track=>{track.onended=finish;});
          capture();
          cb.stopRef.current=finish;
          cb.progress('listening');
          limit=window.setTimeout(finish,60_000);
        }catch(error){reject(error);}
      };
    });
  }finally{release();worker.terminate();}
}
