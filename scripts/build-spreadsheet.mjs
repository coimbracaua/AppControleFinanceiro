import {build} from 'esbuild';
export async function withSpreadsheet(html){
 const client=await build({entryPoints:['lib/client-bundle.js'],bundle:true,write:false,format:'iife',platform:'browser',target:['safari16','chrome100'],minify:true,legalComments:'inline'});
 const ui=await build({entryPoints:['lib/ui-accessibility.js'],bundle:true,write:false,format:'iife',platform:'browser',target:['safari16','chrome100'],minify:true});
 return html.replace('<!-- spreadsheet-module -->',()=>'<script>'+client.outputFiles[0].text+'</script><script>'+ui.outputFiles[0].text+'</script>');
}
