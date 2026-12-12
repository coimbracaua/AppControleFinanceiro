import {autoUpdate, computePosition, flip, offset, shift} from '@floating-ui/dom';

const tip = document.createElement('div');
tip.id = 'action-tooltip';
tip.className = 'ui-tooltip';
tip.setAttribute('role', 'tooltip');
const triggers = 'button[aria-label]';
let anchor, cleanup, timer;

function hide() {
  clearTimeout(timer);
  if (!anchor) return;
  cleanup();
  const ids = (anchor.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== tip.id);
  if (ids.length) anchor.setAttribute('aria-describedby', ids.join(' '));
  else anchor.removeAttribute('aria-describedby');
  anchor = null;
  tip.remove();
}

function show(button) {
  clearTimeout(timer);
  if (anchor === button) return;
  hide();
  anchor = button;
  tip.textContent = button.getAttribute('aria-label');
  tip.style.visibility = 'hidden';
  (button.closest('dialog') || document.body).append(tip);
  button.setAttribute('aria-describedby', [button.getAttribute('aria-describedby'), tip.id].filter(Boolean).join(' '));
  cleanup = autoUpdate(button, tip, async () => {
    const {x, y} = await computePosition(button, tip, {
      strategy: 'fixed', placement: 'top',
      middleware: [offset(6), flip({padding: 8}), shift({padding: 8, crossAxis: true})]
    });
    if (anchor === button) Object.assign(tip.style, {left: x+'px', top: y+'px', visibility: 'visible'});
  });
}

document.addEventListener('pointerover', event => {
  if (event.pointerType === 'touch') return;
  if (event.target === tip) clearTimeout(timer);
  const button = event.target.closest(triggers);
  if (button?.querySelector('.touch-label')) show(button);
});
document.addEventListener('pointerout', event => {
  if (!anchor || event.pointerType === 'touch') return;
  if (event.target === tip || anchor.contains(event.target)) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (anchor !== document.activeElement) hide();
    }, 150);
  }
});
document.addEventListener('focusin', event => {
  const button = event.target.closest(triggers);
  if (button?.querySelector('.touch-label')) show(button);
  else hide();
});
document.addEventListener('focusout', event => {
  if (event.target === anchor) hide();
});
new MutationObserver(() => {
  if (anchor && !anchor.isConnected) hide();
}).observe(document.body, {childList: true, subtree: true});

document.addEventListener('keydown', event => {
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
