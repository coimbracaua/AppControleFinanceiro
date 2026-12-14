import {readFile,stat} from 'node:fs/promises';
export async function checkSize(file){
 const limits=JSON.parse(await readFile(new URL('./build-limits.json',import.meta.url),'utf8'));
 const {size}=await stat(file);
 console.log(file+': '+size+' bytes de '+limits[file]);
 if(!Number.isSafeInteger(limits[file])||size>limits[file])throw Error('Orçamento de tamanho inválido ou excedido para '+file);
}
