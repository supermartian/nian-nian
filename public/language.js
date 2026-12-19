// The DOM holds the current message keys, including transient states such
// as a belly rub or a saved photo. Switching languages leaves WebGL alone.
const messages={
  zh:{
    title:'黏黏 · 摸摸三花猫', name:'黏黏',
    retro:'PS1 复古画面 (P)', retroFailed:'复古画面加载失败，请重试',
    dance:'跳舞', dancing:'再点「跳舞」停止', music:'背景音乐', silent:'音乐暂时无法播放',
    danceStage:'黏黏跳舞时镜头锁定。按 5 停止，或按 1 至 4 切换姿势。',
    stage:'三花猫黏黏。按住猫咪轻抚，拖动空白处旋转，滚轮或双指缩放。方向键转动，长按或按住空格摸猫可让黏黏翻身，轻碰肉垫会缩爪，数字键 1 至 4 切换姿势。',
    camera:'拍照保存', expand:'全屏', collapse:'退出全屏',
    view:'视角', plus:'放大', minus:'缩小', reset:'重置视角',
    pet:'摸一会儿，等她翻身', belly:'摸摸肚皮和肉垫', rotate:'拖动空白处旋转',
    poses:'姿势', sit:'坐下', loaf:'揣手', stand:'站立', walk:'走路',
    loading:'黏黏正在晒太阳…', restoring:'画面恢复中…',
    failed:'未能加载黏黏，请检查网络或 WebGL 2 支持',
    photoFailed:'照片保存失败', photoReady:'照片已生成', noFullscreen:'当前浏览器不支持全屏'
  },
  en:{
    title:'Niannian · Pet the Calico Cat', name:'Niannian',
    retro:'PS1 graphics (P)', retroFailed:'Couldn’t load PS1 graphics. Try again.',
    dance:'Dance', dancing:'Tap Dance again to stop', music:'Music', silent:'Music is unavailable',
    danceStage:'The camera is locked while Niannian dances. Press 5 to stop or 1 to 4 to change poses.',
    stage:'Niannian the calico cat. Stroke her or hold Space until she rolls over. Tap a paw pad to make her pull her paw back. Drag the background or use the arrow keys to rotate. Scroll or pinch to zoom. Press 1 to 4 to change poses.',
    camera:'Save photo', expand:'Enter fullscreen', collapse:'Exit fullscreen',
    view:'View controls', plus:'Zoom in', minus:'Zoom out', reset:'Reset view',
    pet:'Pet her to see her roll over', belly:'Rub her belly or tap a paw', rotate:'Drag to rotate',
    poses:'Poses', sit:'Sit', loaf:'Loaf', stand:'Stand', walk:'Walk',
    loading:'Niannian is basking in the sun…', restoring:'Restoring the scene…',
    failed:'Couldn’t load Niannian. Check your connection and make sure your browser supports WebGL 2.',
    photoFailed:'Couldn’t save the photo', photoReady:'Photo ready', noFullscreen:'Fullscreen is unavailable in this browser'
  }
}

const preference='niannian.language'
const button=document.getElementById('language')
const requested=new URLSearchParams(location.search).get('lang')
function initialLanguage(){
  if(requested==='zh'||requested==='en')return requested
  try{return localStorage.getItem(preference)==='en'?'en':'zh'}
  catch{return 'zh'}
}

let language=initialLanguage()
export function text(key){return messages[language][key]}
export function setText(el,key){
  el.dataset.text=key
  el.textContent=key?text(key):''
}
export function setLabel(el,key){
  el.dataset.label=key
  el.setAttribute('aria-label',text(key))
  if(el.tagName==='BUTTON')el.title=text(key)
}

function render(){
  const chinese=language==='zh'
  document.documentElement.lang=chinese?'zh-CN':'en'
  document.title=text('title')
  for(const el of document.querySelectorAll('[data-text]'))setText(el,el.dataset.text)
  for(const el of document.querySelectorAll('[data-label]'))setLabel(el,el.dataset.label)
  button.lang=chinese?'en':'zh-CN'
  button.querySelector('span').textContent=chinese?'EN':'中文'
  button.title=chinese?'Switch to English':'切换到中文'
  button.setAttribute('aria-label',button.title)
}

button.addEventListener('click',()=>{
  language=language==='zh'?'en':'zh'
  render()
  try{localStorage.setItem(preference,language)}catch{/* Private browsing may disable storage. */}
  const url=new URL(location.href)
  url.searchParams.set('lang',language)
  history.replaceState(history.state,'',url)
})
render()
