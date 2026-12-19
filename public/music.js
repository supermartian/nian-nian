// Keep the animation clock running while the clip loads or is muted.
import {duration} from './dance.js'

const fadeIn=.24,fadeOut=.32

// AAC decoding can overshoot full scale. Leave some headroom for the
// loudest beat and soften the loop seam once, before playback starts.
function prepareLoop(buffer){
  const end=Math.min(buffer.length,Math.round(duration*buffer.sampleRate))
  const width=Math.min(end>>1,Math.round(.035*buffer.sampleRate))
  let peak=0
  for(let c=0;c<buffer.numberOfChannels;c++){
    const samples=buffer.getChannelData(c)
    for(let i=0;i<end;i++)peak=Math.max(peak,Math.abs(samples[i]))
  }
  for(let c=0;c<buffer.numberOfChannels;c++){
    const samples=buffer.getChannelData(c)
    if(peak>.92)for(let i=0;i<end;i++)samples[i]*=.92/peak
    for(let i=0;i<width;i++){
      const t=i/width,g=t*t*(3-2*t)
      samples[i]*=g
      samples[end-1-i]*=g
    }
  }
  return buffer
}

export function soundtrack(failed){
  let context,buffer,voice,start=0,playing=false,offset=0
  function time(){
    if(!playing)return offset
    const elapsed=voice?context.currentTime-start:performance.now()*.001-start
    return (elapsed+offset)%duration
  }
  function stop(){
    offset=time()
    playing=false
    if(!voice)return
    const {source,gain}=voice
    const now=context.currentTime
    // The user can stop or mute partway through the attack.
    const level=Math.min(1,Math.max(0,(now-start)/fadeIn))
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(level,now)
    gain.linearRampToValueAtTime(0,now+fadeOut)
    source.stop(now+fadeOut)
    voice=null
  }
  // Resume in the click handler, before waiting for the camera to arrive.
  function prepare(){
    try{
      context??=new AudioContext()
      const ready=context.resume()
      buffer??=fetch('dance.m4a').then(r=>{
        if(!r.ok)throw Error('Audio '+r.status)
        return r.arrayBuffer()
      }).then(data=>context.decodeAudioData(data)).then(prepareLoop)
      return Promise.all([buffer,ready]).then(([track])=>track).catch(()=>{buffer=null})
    }catch{return Promise.resolve()}
  }
  let request=0
  async function play(enabled,phase){
    const id=++request
    stop()
    offset=phase
    playing=true
    start=performance.now()*.001
    if(!enabled)return
    const track=await prepare()
    if(!playing||id!==request)return
    if(!track)return failed()
    const source=context.createBufferSource(),volume=context.createGain()
    source.buffer=track
    source.loop=true
    source.loopEnd=duration
    source.connect(volume).connect(context.destination)
    source.onended=()=>{source.disconnect();volume.disconnect()}
    offset=time()
    start=context.currentTime
    const gain=volume.gain
    gain.setValueAtTime(0,start)
    gain.linearRampToValueAtTime(1,start+fadeIn)
    source.start(start,offset)
    voice={source,gain}
  }
  return {time,prepare,play,stop}
}
