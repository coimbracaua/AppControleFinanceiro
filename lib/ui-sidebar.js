import {icon} from './ui-icons.js';

export function installSidebar(){
  const nav=document.getElementById('desktopNav');
  const header=document.querySelector('.app-header');
  function measureHeader(){
    document.documentElement.style.setProperty('--header-h',header.getBoundingClientRect().height+'px');
  }
  measureHeader();
  if('ResizeObserver' in window)new ResizeObserver(measureHeader).observe(header);
  else window.addEventListener('resize',measureHeader);
  const key='bolso.sidebar.collapsed';
  let collapsed=false;
  try{collapsed=localStorage.getItem(key)==='true'}catch{}
  const toggle=document.createElement('button');
  toggle.type='button';
  toggle.id='sidebarToggle';
  toggle.setAttribute('aria-controls',nav.id);
  const text=document.createElement('span');
  toggle.append(icon('panel'),text);
  function update(){
    nav.classList.toggle('collapsed',collapsed);
    text.textContent=collapsed?'Expandir menu':'Recolher menu';
    toggle.setAttribute('aria-expanded',String(!collapsed));
    toggle.setAttribute('aria-label',text.textContent);
    for(const button of nav.querySelectorAll('button')){
      if(collapsed)button.dataset.tooltip=button.getAttribute('aria-label');
      else delete button.dataset.tooltip;
    }
  }
  function mount(){
    if(nav.contains(toggle))return;
    for(const button of nav.querySelectorAll('[data-page]')){
      const name=document.createElement('span');
      name.textContent=button.textContent;
      button.setAttribute('aria-label',name.textContent);
      button.replaceChildren(icon(button.dataset.page),name);
    }
    nav.prepend(toggle);
    update();
  }
  toggle.onclick=()=>{
    collapsed=!collapsed;
    try{localStorage.setItem(key,String(collapsed))}catch{}
    update();
  };
  new MutationObserver(mount).observe(nav,{childList:true});
  mount();
}
