import {installDates} from './ui-dates.js';
import {installDetails} from './ui-details.js';
import {installSidebar} from './ui-sidebar.js';
import {installSelects} from './ui-select.js';
import {autoUpdate, computePosition, flip, offset, shift} from '@floating-ui/dom';

const tip = document.createElement('div');
tip.id = 'action-tooltip';
tip.className = 'ui-tooltip';
tip.setAttribute('role', 'tooltip');
const triggers = 'button[aria-label]';
let anchor, cleanup, timer, removal;

function hide() {
  clearTimeout(timer);
  if (!anchor) return;
  cleanup();
  const ids = (anchor.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== tip.id);
  if (ids.length) anchor.setAttribute('aria-describedby', ids.join(' '));
  else anchor.removeAttribute('aria-describedby');
  anchor = null;
  tip.classList.remove('visible');
  tip.setAttribute('aria-hidden','true');
  removal=setTimeout(()=>tip.remove(),matchMedia('(prefers-reduced-motion: reduce)').matches?0:150);
}

function show(button) {
  clearTimeout(timer);
  if (anchor === button) return;
  hide();
  clearTimeout(removal);
  tip.removeAttribute('aria-hidden');
  anchor = button;
  tip.textContent = button.dataset.tooltip || button.getAttribute('aria-label');
  tip.style.visibility = 'hidden';
  (button.closest('dialog') || document.body).append(tip);
  button.setAttribute('aria-describedby', [button.getAttribute('aria-describedby'), tip.id].filter(Boolean).join(' '));
  cleanup = autoUpdate(button, tip, async () => {
    const {x, y} = await computePosition(button, tip, {
      strategy: 'fixed', placement: button.closest('#desktopNav')?'right':'top',
      middleware: [offset(6), flip({padding: 8}), shift({padding: 8, crossAxis: true})]
    });
    if (anchor !== button) return;
    Object.assign(tip.style, {left: x+'px', top: y+'px', visibility: 'visible'});
    tip.classList.add('visible');
  });
}

document.addEventListener('click',event=>{
  if(anchor?.matches('#sidebarToggle,#themeControl')&&anchor.contains(event.target))tip.textContent=anchor.dataset.tooltip||anchor.getAttribute('aria-label');
});

document.addEventListener('pointerover', event => {
  if (event.pointerType === 'touch') return;
  if (event.target === tip) clearTimeout(timer);
  const button = event.target.closest('[data-tooltip]') || event.target.closest(triggers);
  if (button?.dataset.tooltip) show(button);
  else if (button?.matches('.icon-action,.install-control') || button?.querySelector('.touch-label')) show(button);
});
// Um clique no botão já focado por Tab pode conservar :focus-visible no Chrome.
let pressedAnchor, touchInput=false;
document.addEventListener('pointerdown',event=>{
  touchInput=event.pointerType==='touch';
  if(touchInput)hide();
  pressedAnchor=anchor?.contains(event.target)?anchor:null;
});
document.addEventListener('pointerout', event => {
  if (!anchor || event.pointerType === 'touch') return;
  if (anchor.contains(event.relatedTarget)) return;
  if (event.target === tip || anchor.contains(event.target)) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (anchor !== pressedAnchor && anchor?.matches(':focus-visible')) return;
      hide();
    }, 150);
  }
});
document.addEventListener('focusin', event => {
  if(touchInput)return hide();
  if(event.target.closest('dialog.opening') && event.target.matches('#closeSheet,#closeModal'))return hide();
  const button = event.target.closest('[data-tooltip]') || event.target.closest(triggers);
  if (button?.dataset.tooltip) show(button);
  else if (button?.matches('.icon-action,.install-control') || button?.querySelector('.touch-label')) show(button);
  else hide();
});
document.addEventListener('focusout', event => {
  if (event.target === pressedAnchor) pressedAnchor=null;
  if (event.target === anchor) hide();
});
function enhancePasswords(form) {
  if (form.dataset.passwordUi) return;
  form.dataset.passwordUi = 'true';
  for (const input of form.querySelectorAll('input[type=password]')) {
    if (form.querySelector('button[aria-controls="'+input.id+'"]')) continue;
    const row = document.createElement('span');
    row.className = 'password-row';
    const label = input.closest('label');
    if (label) {
      label.htmlFor = input.id;
      label.after(row);
    } else input.before(row);
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'text';
    toggle.setAttribute('aria-controls', input.id);
    toggle.setAttribute('aria-label', input.id === 'confirmPassword' ? 'Mostrar confirmação da senha' : 'Mostrar senha');
    toggle.setAttribute('aria-pressed', 'false');
    toggle.textContent = 'Mostrar';
    toggle.onclick = () => {
      const reveal = input.type === 'password';
      input.type = reveal ? 'text' : 'password';
      toggle.setAttribute('aria-pressed', String(reveal));
      toggle.textContent = reveal ? 'Ocultar' : 'Mostrar';
    };
    row.append(input, toggle);
  }
  const password = form.querySelector('#password');
  const confirm = form.querySelector('#confirmPassword');
  if (!password || !confirm) return;
  const hint = document.createElement('small');
  hint.id = 'passwordStrength';
  hint.setAttribute('role','status');
  hint.setAttribute('aria-live','polite');
  hint.setAttribute('aria-atomic','true');
  password.setAttribute('aria-describedby', [password.getAttribute('aria-describedby'),hint.id].filter(Boolean).join(' '));
  const container = password.closest('label,.password-box') || password.parentElement;
  container.after(hint);
  const groups = [
    ['minúsculas', /\p{Ll}/u],
    ['maiúsculas', /\p{Lu}/u],
    ['números', /\p{N}/u],
    ['símbolos', /[\p{P}\p{S}]/u]
  ];
  const list = new Intl.ListFormat('pt-BR', {type:'disjunction'});
  const update = () => {
    const value = password.value;
    const missing = groups.filter(([,pattern]) => !pattern.test(value)).map(([name]) => name);
    const length = value.length < 12
      ? value.length+' de 12 caracteres.'
      : 'Comprimento suficiente ('+value.length+' caracteres).';
    const variety = missing.length
      ? 'Varie a senha usando '+list.format(missing)+' (opcional).'
      : 'Boa variedade de caracteres.';
    hint.textContent = length+' '+variety;
  };
  password.addEventListener('input',update);
  update();
}

new MutationObserver(() => {
  if (anchor && (!anchor.isConnected || (anchor.closest('#desktopNav') && !anchor.dataset.tooltip))) hide();
  const form = document.getElementById('loginForm');
  if (form) enhancePasswords(form);
}).observe(document.body, {childList: true, subtree: true});

document.addEventListener('keydown', event => {
  pressedAnchor=null;touchInput=false;
  if (event.key === 'Escape') hide();
  const nav = event.target.closest('.bottom-nav, #desktopNav, .module-grid');
  if (!nav || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const buttons = [...nav.querySelectorAll('button:enabled')].filter(b => b.getClientRects().length);
  const index = buttons.indexOf(event.target);
  if (index < 0) return;
  const count = buttons.length;
  const next = {ArrowLeft: index-1, ArrowUp: index-1, ArrowRight: index+1, ArrowDown: index+1, Home: 0, End: count-1};
  if (!Object.hasOwn(next, event.key)) return;
  event.preventDefault();
  buttons[(next[event.key]+count)%count].focus();
});

installSelects();

installSidebar();

installDetails();

installDates();
