import {autoUpdate,computePosition,flip,shift,offset,size} from '@floating-ui/dom';
import {icon} from './ui-icons.js';

const controls=new WeakMap();
let current, sequence=0;
function label(select){
  const element=select.labels?.[0];
  return select.getAttribute('aria-label') || element?.querySelector('.sr-only')?.textContent ||
    Array.from(element?.childNodes||[]).filter(n=>n.nodeType===3).map(n=>n.textContent).join(' ').trim() || select.name || select.id;
}
function display(node,opt){
  node.replaceChildren();
  if(!opt)return;
  const text=document.createElement('span');
  text.textContent=opt.label;
  if(opt.closest('select').name==='icon'){
    node.append(icon(opt.value));
    text.textContent=opt.label.replace(opt.value,'').trim();
  }
  node.append(text);
}
function close(restore=false){
  if(!current)return;
  const {button,list,stop}=current;
  current=null;
  stop();
  button.setAttribute('aria-expanded','false');
  button.removeAttribute('aria-controls');
  button.removeAttribute('aria-activedescendant');
  list.remove();
  if(restore)button.focus({preventScroll:true});
}
function open(select,button,letter){
  close();
  const options=Array.from(select.options).filter(o=>!o.hidden&&!o.matches(':disabled'));
  if(!options.length||button.disabled)return;
  const list=document.createElement('div');
  list.id='options-'+(++sequence);
  list.className='ui-list';
  list.onmousedown=e=>e.preventDefault();
  list.setAttribute('role','listbox');
  list.setAttribute('aria-label',label(select));
  let index=Math.max(0,options.indexOf(select.selectedOptions[0]));
  function activate(next){
    index=next;
    const row=list.children[index];
    button.setAttribute('aria-activedescendant',row.id);
    list.querySelector('.pointed')?.classList.remove('pointed');
    row.classList.add('pointed');
    row.scrollIntoView({block:'nearest'});
  }
  function choose(i){
    const changed=select.selectedIndex!==options[i].index;
    select.selectedIndex=options[i].index;
    close(true);
    if(changed){
      select.dispatchEvent(new Event('change',{bubbles:true}));
      if(!button.isConnected&&select.id)queueMicrotask(()=>controls.get(document.getElementById(select.id))?.button.focus());
    }
  }
  options.forEach((opt,i)=>{
    const row=document.createElement('div');
    row.id=list.id+'-'+i;
    row.setAttribute('role','option');
    row.setAttribute('aria-selected',String(opt.selected));
    display(row,opt);
    if(opt.selected)row.append(icon('check'));
    row.onclick=()=>choose(i);
    list.append(row);
  });
  function jump(key){
    for(let step=1;step<=options.length;step++){
      const next=(index+step)%options.length;
      if(options[next].label.trim().charAt(0).localeCompare(key,'pt-BR',{sensitivity:'base'})===0){activate(next);break}
    }
  }
  const handleKey=e=>{
    const key=e.key;
    if(key==='Tab'){close(true);return}
    if(e.ctrlKey||e.altKey||e.metaKey)return;
    e.preventDefault();
    e.stopPropagation();
    if(key==='Escape')close(true);
    else if(key==='Enter'||key===' ')choose(index);
    else if(key==='Home')activate(0);
    else if(key==='End')activate(options.length-1);
    else if(key==='ArrowDown')activate(Math.min(options.length-1,index+1));
    else if(key==='ArrowUp')activate(Math.max(0,index-1));
    else if(key.length===1)jump(key);
  };
  button.setAttribute('aria-expanded','true');
  button.setAttribute('aria-controls',list.id);
  list.style.visibility='hidden';
  (button.closest('dialog')||document.body).append(list);
  const stop=autoUpdate(button,list,async()=>{
    const {x,y}=await computePosition(button,list,{strategy:'fixed',placement:'bottom-start',middleware:[
      offset(5),flip({padding:8}),shift({padding:8}),
      size({padding:8,apply({availableHeight,rects}){
        list.style.minWidth=rects.reference.width+'px';
        list.style.maxHeight=Math.min(320,availableHeight)+'px';
      }})
    ]});
    if(current?.list!==list)return;
    Object.assign(list.style,{left:x+'px',top:y+'px',visibility:'visible'});
    activate(index);
  });
  current={list,button,stop,handleKey};
  button.focus({preventScroll:true});
  activate(index);
  if(letter)jump(letter);
}
function sync(select){
  if(select.multiple||select.size>1)return;
  let state=controls.get(select);
  if(!state){
    const button=document.createElement('button');
    button.type='button';
    button.className='ui-select';
    button.setAttribute('role','combobox');
    button.setAttribute('aria-haspopup','listbox');
    button.setAttribute('aria-expanded','false');
    select.after(button);
    select.classList.add('ui-native');
    select.tabIndex=-1;
    select.setAttribute('aria-hidden','true');
    state={button};
    controls.set(select,state);
    button.onclick=()=>current?.button===button?close(true):open(select,button);
    button.onkeydown=e=>{
      if(current?.button===button)return current.handleKey(e);
      if(e.ctrlKey||e.metaKey||e.altKey)return;
      if(e.key==='ArrowDown'||e.key==='ArrowUp'||(e.key.length===1&&e.key!==' ')){
        e.preventDefault();
        open(select,button,e.key.length===1?e.key:null);
      }
    };
    select.addEventListener('focus',()=>button.focus());
    select.addEventListener('change',()=>sync(select));
  }
  const {button}=state;
  if(button.disabled!==select.matches(':disabled'))button.disabled=select.matches(':disabled');
  if(button.hidden!==select.hidden)button.hidden=select.hidden;
  const opt=select.selectedOptions[0];
  const name=label(select);
  const signature=JSON.stringify([name,opt?.value,opt?.label]);
  if(state.signature!==signature){
    state.signature=signature;
    display(button,opt);
    button.append(icon('arrow'));
    button.setAttribute('aria-label',[name,opt?.label].filter(Boolean).join(', '));
  }
  if(document.activeElement===select)button.focus();
}
export function installSelects(){
  function refresh(){
    if(current&&(!current.button.isConnected||!current.button.getClientRects().length))close();
    document.querySelectorAll('select').forEach(sync);
  }
  new MutationObserver(refresh).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled','hidden','selected']});
  document.addEventListener('change',()=>queueMicrotask(refresh));
  document.addEventListener('focusin',e=>{
    if(current && !current.list.contains(e.target) && e.target!==current.button)close();
  });
  document.addEventListener('pointerdown',e=>{
    if(current&&!current.list.contains(e.target)&&!current.button.contains(e.target))close();
  },true);
  document.addEventListener('close',()=>close(),true);
  refresh();
}
