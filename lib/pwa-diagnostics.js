export const INSTALL_ORIGINS=['https://appfinanceiro-rust-six.vercel.app','https://appfinanceiro-coimbracaua.vercel.app'];
const CHECKS=[['/','text/html'],['/manifest.webmanifest','application/manifest+json'],['/icons/icon-512.png','image/png'],['/sw.js','javascript']];
function isProtected(response){
 if([401,403].includes(response.status))return true;
 if(response.status<300||response.status>=400)return false;
 try{
  const target=new URL(response.headers.get('location'));
  return target.origin==='https://vercel.com'&&target.pathname==='/sso-api';
 }catch{return false}
}

export async function checkInstallation(fetcher=fetch){
 const results=await Promise.all(INSTALL_ORIGINS.map(async origin=>{
  const assets=await Promise.all(CHECKS.map(async([path,type])=>{try{const response=await fetcher(origin+path,{redirect:'manual',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8000)});const contentType=response.headers.get('content-type')||'';await response.body?.cancel();return{path,status:response.status,protected:isProtected(response),ok:response.status===200&&contentType.includes(type)}}catch{return{path,status:0,ok:false}}}));
  const protectedAccess=assets.some(asset=>asset.protected);
  const installable=origin===INSTALL_ORIGINS[0]&&assets.every(a=>a.ok);
  const status=protectedAccess?'protected':installable?'available':assets.every(a=>a.ok)?'alternate':'unavailable';
  return {origin,installable,status,protected:protectedAccess,assets};
 }));return{installUrl:INSTALL_ORIGINS[0]+'/?install=1',results};
}
