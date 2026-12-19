// The animation runs even while the audio asset is loading or muted.
// Schedule the buffer at the current dance phase, never restart the dance.
import {duration} from './dance.js'

export function soundtrack(failed){
  let context,buffer,source,start=0,playing=false,sound=false
  let offset=0
  function time(){
    if(!playing)return offset
    const elapsed=source?context.currentTime-start:performance.now()*.001-start
    return (elapsed+offset)%duration
  }
  function stop(){
    offset=time()
    playing=false
    if(source){
      source.stop()
      source.disconnect()
      source=null
    }
  }
  async function play(enabled){
    stop()
    sound=enabled
    playing=true
    start=performance.now()*.001
    if(!enabled)return
    try{
      context??=new AudioContext()
      const ready=context.resume()
      buffer??=fetch('dance.m4a').then(r=>{
        if(!r.ok)throw Error('Audio '+r.status)
        return r.arrayBuffer()
      }).then(data=>context.decodeAudioData(data))
      const [track]=await Promise.all([buffer,ready])
      if(!playing||!sound||source)return
      offset=time()
      start=context.currentTime
      source=context.createBufferSource()
      source.buffer=track
      source.loop=true
      source.loopEnd=duration
      source.connect(context.destination)
      source.start(start,offset)
    }catch{
      buffer=null
      if(sound&&playing){sound=false;failed()}
    }
  }
  return {time,play,stop,reset(){stop();offset=0}}
}
