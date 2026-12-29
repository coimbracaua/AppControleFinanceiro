import {icon} from './ui-icons.js';

export function installDates(){
  if(!CSS.supports('selector(input::-webkit-calendar-picker-indicator)'))return;
  const root=document.documentElement;
  const calendar=icon('planning');
  function update(){
    const style=getComputedStyle(root);
    const color=style.getPropertyValue('--accent').trim()||style.getPropertyValue('--green').trim();
    calendar.setAttribute('stroke',color);
    const svg=new XMLSerializer().serializeToString(calendar);
    root.style.setProperty('--calendar-icon','url("data:image/svg+xml,'+encodeURIComponent(svg)+'")');
    root.classList.add('custom-dates');
  }
  update();
  new MutationObserver(update).observe(root,{attributes:true,attributeFilter:['data-theme']});
  document.addEventListener('click',event=>{
    const field=event.target;
    if(!field.matches('input[type=month],input[type=date]')||!field.showPicker||field.readOnly||field.disabled)return;
    try{
      field.showPicker();
      event.preventDefault();
    }catch{
      // Mantém a abertura nativa onde o navegador restringe showPicker.
    }
  });
}
