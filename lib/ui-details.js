import {icon} from './ui-icons.js';

const nativeMotion=CSS.supports('selector(details::details-content)') &&
  CSS.supports('interpolate-size:allow-keywords') && CSS.supports('transition-behavior:allow-discrete');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');

function fallback(details,summary){
  if(!details.animate)return;
  const content=document.createElement('div');
  while(summary.nextSibling)content.append(summary.nextSibling);
  details.append(content);
  let motion;
  summary.addEventListener('click',event=>{
    if(event.defaultPrevented||event.target.closest('a,button,input,select')||reduced.matches)return;
    event.preventDefault();
    if(motion){motion.reverse();return}
    const opening=!details.open;
    details.open=true;
    const expanded={height:content.scrollHeight+'px',opacity:1,overflow:'hidden'};
    const closed={height:'0px',opacity:0,overflow:'hidden'};
    motion=content.animate([closed,expanded],{duration:210,easing:'ease-out'});
    if(!opening)motion.reverse();
    motion.onfinish=()=>{
      details.open=motion.playbackRate>0;
      motion=null;
    };
  });
}
function enhance(details){
  const summary=details.querySelector(':scope > summary');
  if(!summary||summary.querySelector('.details-arrow'))return;
  const arrow=icon('arrow');
  arrow.classList.add('details-arrow');
  summary.prepend(arrow);
  if(!nativeMotion)fallback(details,summary);
}
export function installDetails(){
  document.querySelectorAll('details').forEach(enhance);
  new MutationObserver(records=>{
    for(const record of records){
      for(const node of record.addedNodes){
        if(node.nodeType!==1)continue;
        if(node.matches('details'))enhance(node);
        if(node.matches('summary')&&node.parentElement?.matches('details'))enhance(node.parentElement);
        node.querySelectorAll('details').forEach(enhance);
      }
    }
  }).observe(document.body,{subtree:true,childList:true});
}
