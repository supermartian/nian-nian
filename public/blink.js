// Closure is measured from 0 (fully open) to 1 (lids touching). Keep the
// contact interval explicit so slower displays don't skip the closed frame.
const ease=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t)}
export function closure(t,pet){
  const phase=(t+2.56)%5.9
  const blink=ease(phase/.105)*(1-ease((phase-.169)/.188))
  const relaxed=ease((pet-.035)/.85)
  // An ongoing stroke keeps the lids together through the head movement.
  return 1-(1-blink)*(1-relaxed)
}
