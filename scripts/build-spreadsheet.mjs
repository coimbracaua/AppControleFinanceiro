import {appIconSprite,iconRef} from '../lib/ui-icons.js';
import {build} from 'esbuild';
export async function withSpreadsheet(html){
 const result=await build({entryPoints:['lib/spreadsheet-browser.js'],bundle:true,write:false,format:'iife',globalName:'SpreadsheetImport',platform:'browser',target:['safari16','chrome100'],minify:true,legalComments:'inline'});
 // Share the common financial domain across the three browser entry points.
 const domain=await build({stdin:{contents:"import * as FinanceDomain from './lib/finance-browser.js';import * as PlanningView from './lib/planning-view.js';import * as Recurrence from './lib/finance-recurrence.js';Object.assign(globalThis,{FinanceDomain,PlanningView,Recurrence});",resolveDir:process.cwd()},bundle:true,write:false,format:'iife',platform:'browser',target:['safari16','chrome100'],minify:true});
 const cards=await build({entryPoints:['lib/finance-cards.js'],bundle:true,write:false,format:'iife',globalName:'Cards',platform:'browser',target:['safari16','chrome100'],minify:true});
 const cardsView=await build({entryPoints:['lib/cards-view.js'],bundle:true,write:false,format:'iife',globalName:'CardsView',platform:'browser',target:['safari16','chrome100'],minify:true});
 const subscriptions=await build({entryPoints:['lib/finance-subscriptions.js'],bundle:true,write:false,format:'iife',globalName:'Subscriptions',platform:'browser',target:['safari16','chrome100'],minify:true});
 const subscriptionsView=await build({entryPoints:['lib/subscriptions-view.js'],bundle:true,write:false,format:'iife',globalName:'SubscriptionsView',platform:'browser',target:['safari16','chrome100'],minify:true});
 const debts=await build({entryPoints:['lib/finance-debts.js'],bundle:true,write:false,format:'iife',globalName:'Debts',platform:'browser',target:['safari16','chrome100'],minify:true});
 const debtsView=await build({entryPoints:['lib/debts-view.js'],bundle:true,write:false,format:'iife',globalName:'DebtsView',platform:'browser',target:['safari16','chrome100'],minify:true});
 const phase4=await build({entryPoints:['lib/finance-phase4.js'],bundle:true,write:false,format:'iife',globalName:'Phase4',platform:'browser',target:['safari16','chrome100'],minify:true});
 const phase4View=await build({entryPoints:['lib/phase4-view.js'],bundle:true,write:false,format:'iife',globalName:'Phase4View',platform:'browser',target:['safari16','chrome100'],minify:true});
 const insights=await build({entryPoints:['lib/finance-insights.js'],bundle:true,write:false,format:'iife',globalName:'Insights',platform:'browser',target:['safari16','chrome100'],minify:true});
 const insightsView=await build({entryPoints:['lib/insights-view.js'],bundle:true,write:false,format:'iife',globalName:'InsightsView',platform:'browser',target:['safari16','chrome100'],minify:true});
 const ofx=await build({entryPoints:['lib/ofx.js'],bundle:true,write:false,format:'iife',globalName:'OFX',platform:'browser',target:['safari16','chrome100'],minify:true});
 const ui=await build({entryPoints:['lib/ui-accessibility.js'],bundle:true,write:false,format:'iife',platform:'browser',target:['safari16','chrome100'],minify:true});
 // Seed the same preference before the stylesheet or first paint; the app owns changes afterward.
 const themeSeed='<script>(()=>{let t;try{t=JSON.parse(localStorage.getItem("bolso-ui-preferences"))?.theme}catch{}document.documentElement.dataset.theme=t==="dark"||t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"})()</script>';
 return html.replace('<!-- theme-seed -->',themeSeed).replace('<!-- ui-sprite -->',appIconSprite).replace(/<!-- ui-icon:([a-z]+) -->/g,(_,key)=>iconRef(key)).replace('<!-- spreadsheet-module -->',()=>'<script>'+domain.outputFiles[0].text+'</script><script>'+result.outputFiles[0].text+'</script><script>'+cards.outputFiles[0].text+'</script><script>'+cardsView.outputFiles[0].text+'</script><script>'+subscriptions.outputFiles[0].text+'</script><script>'+subscriptionsView.outputFiles[0].text+'</script><script>'+debts.outputFiles[0].text+'</script><script>'+debtsView.outputFiles[0].text+'</script><script>'+phase4.outputFiles[0].text+'</script><script>'+phase4View.outputFiles[0].text+'</script><script>'+insights.outputFiles[0].text+'</script><script>'+insightsView.outputFiles[0].text+'</script><script>'+ofx.outputFiles[0].text+'</script><script>'+ui.outputFiles[0].text+'</script>');
}
