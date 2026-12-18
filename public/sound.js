// A breath cycles between two pitches, amplitude-modulating a low harmonic
// pulse train and filtered, correlated noise. Nothing plays before opt-in.
export function purr(){
  const ctx=new AudioContext()
  const gain=ctx.createGain()
  const audio=ctx.createBuffer(1,ctx.sampleRate*8,ctx.sampleRate)
  const wave=audio.getChannelData(0)
  let phase=0,noise=0
  for(let i=0;i<wave.length;i++){
    const t=i/ctx.sampleRate
    const breath=Math.sin(Math.PI*t)
    phase+=(25.25+breath*1.7+.25*Math.sin(5*Math.PI*t))*Math.PI*2/ctx.sampleRate
    noise=.94*noise+.06*(Math.random()*2-1)
    const pulse=Math.exp(2.7*(Math.cos(phase)-1))
    const buzz=.34*Math.sin(2*phase)+.4*Math.sin(3*phase)+.21*Math.sin(4*phase)+.09*Math.sin(7*phase)
    wave[i]=((noise*3.1+.32)*pulse+.4*buzz-.08)*Math.pow(Math.abs(breath),.46)
  }
  const source=ctx.createBufferSource()
  source.buffer=audio
  source.loop=true
  gain.gain.value=0
  source.connect(gain).connect(ctx.destination)
  source.start()
  return {
    toggle(enabled){if(enabled)ctx.resume()},
    level(value){gain.gain.setTargetAtTime(value,ctx.currentTime,.13)}
  }
}
