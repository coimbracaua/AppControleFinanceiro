const paths = {
  '◎':'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20 M12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10',
  '✈':'M3 10l2-2 6 1 6-6q4-2 4 2l-6 7 1 7-2 2-3-6-4 3-1 3-2-2-2-2 3-1 3-4z',
  '⌂':'M3 10l9-8 9 8v11h-6v-7H9v7H3z',
  '♡':'M12 21L4 13C-3 5 7 0 12 6c5-6 15-1 8 7z',
  '✦':'M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z',
  sun:'M12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  moon:'M20.8 14.3A9 9 0 0 1 9.7 3.2a9 9 0 1 0 11.1 11.1Z',
  close:'M6 6l12 12M18 6L6 18',
  install:'M12 3v12m-4-4 4 4 4-4M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
  upload:'M12 16V3m-4 4 4-4 4 4M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
  add:'M12 5v14M5 12h14',
  more:'M5.5 12h.4M11.8 12h.4M18.1 12h.4',
  next:'M9 5l7 7-7 7',
  edit:'M4 20l4.5-1 12-12a2 2 0 0 0-3-3l-12 12zM15 6l3 3',
  trash:'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 10v8m4-8v8',
  check:'M4 12l5 5L20 6',
  arrow:'M6 9l6 6 6-6',
  overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  transactions:'M3 7h18l-4-4 M21 17H3l4 4',
  accounts:'M20 7H4a2 2 0 0 1 0-4h13v4 M2 5v14q0 2 2 2h16V7 M21 11h-6v5h6z',
  cards:'M3 5h18v14H3z M3 10h18 M7 15h3',
  planning:'M3 5h18v16H3z M3 10h18 M8 3v4 M16 3v4 M8 15h2',
  goals:'M4 22V3q4-2 8 0t8 0v11q-4 2-8 0t-8 0',
  budgets:'M10 3a9 9 0 1 0 11 11H10z M14 2a9 9 0 0 1 8 8h-8z',
  subscriptions:'M3 10a9 9 0 0 1 15-5l3 3 M21 3v5h-5 M21 14a9 9 0 0 1-15 5l-3-3 M3 21v-5h5',
  debts:'M5 3h14v18l-4-2-3 2-3-2-4 2z M9 8h6 M9 13h4',
  wishes:'M4 8h16l1 13H3z M8 10V6a4 4 0 0 1 8 0v4',
  insights:'M3 3v18h18 M8 16v-5 M13 16V5 M18 16V9',
  reconciliation:'M3 6l2 2 4-5 M12 6h9 M3 16l2 2 4-5 M12 16h9',
  settings:'M3 7h6m4 0h8M3 17h10m4 0h4 M9 5h4v4H9z M13 15h4v4h-4z',
  panel:'M3 4h18v16H3z M9 4v16'
};
export function icon(key) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [attr,value] of Object.entries({viewBox:'0 0 24 24',width:20,height:20,fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linejoin':'round','stroke-linecap':'round','aria-hidden':'true'}))svg.setAttribute(attr,value);
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',paths[key] || paths['◎']);
  svg.append(path);
  return svg;
}

export function iconMarkup(key){
  return '<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+(paths[key]||paths['◎'])+'"/></svg>';
}

// Embed once, at build time. Navigation uses the same geometry as the desktop sidebar.
// Fragment-only SVG references need no network or post-render DOM mutation.
export function appIconSprite(){
  return '<svg xmlns="http://www.w3.org/2000/svg" class="icon-sprite" aria-hidden="true" focusable="false" width="0" height="0"><defs>'+
    Object.entries(paths).filter(([key])=>/^[a-z]+$/.test(key)).map(([key,path])=>
      '<symbol id="bolso-icon-'+key+'" viewBox="0 0 24 24"><path d="'+path+'"/></symbol>'
    ).join('')+'</defs></svg>';
}

export function iconRef(key){
  return '<svg class="ui-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#bolso-icon-'+key+'"></use></svg>';
}
