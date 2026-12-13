import {iconMarkup} from './ui-icons.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function emptyState(symbol,message,options){
 if(options){
  const {title,action,label}=options;
  return '<div class="section-empty empty">'+iconMarkup(symbol)+'<div><h3>'+esc(title)+'</h3><p>'+esc(message)+'</p><button data-action="'+esc(action)+'">'+esc(label)+'</button></div></div>';
 }
 return '<div class="section-empty">'+iconMarkup(symbol)+'<span>'+esc(message)+'</span></div>';
}
