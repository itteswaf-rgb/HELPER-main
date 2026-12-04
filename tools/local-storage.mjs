import fs from 'node:fs';
import path from 'node:path';
import {promisify} from 'node:util';
import {evidenceKey,evidenceLimit} from '../platform/media.mjs';
const realpath=promisify(fs.realpath.native);

export function localEvidence(folder){
 fs.mkdirSync(folder,{recursive:true,mode:0o700});
 if(!fs.lstatSync(folder).isDirectory())throw Error('The evidence folder must be a local directory.');
 const root=fs.realpathSync.native(folder);
 function file(id){
  if(!evidenceKey(id))throw Error('Invalid evidence key.');
  if(!fs.lstatSync(folder).isDirectory()||fs.realpathSync.native(folder)!==root)throw Error('Evidence folder changed.');
  return path.join(root,id);
 }
 return {
  async put(id,bytes){await fs.promises.writeFile(file(id),bytes,{flag:'wx',mode:0o600});},
  async delete(id){
   await fs.promises.unlink(file(id)).catch(error=>{if(error.code!=='ENOENT')throw error;});
  },
  async get(id){
   const target=file(id);
   let handle;
   try{
    if(!(await fs.promises.lstat(target)).isFile()||await realpath(target)!==target)return null;
    handle=await fs.promises.open(target,'r');
    const {size}=await handle.stat();
    if(size<=0||size>evidenceLimit)return null;
    const bytes=new Uint8Array(size);
    let offset=0;
    while(offset<size){
     const {bytesRead}=await handle.read(bytes,offset,size-offset,offset);
     if(!bytesRead)return null;
     offset+=bytesRead;
    }
    return {size,arrayBuffer:async()=>bytes.buffer};
   }catch(error){if(error.code==='ENOENT')return null;throw error;}
   finally{await handle?.close();}
  }
 };
}

const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript','.js':'text/javascript',
 '.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
export function staticAssets(folder){
 if(!fs.lstatSync(folder).isDirectory())throw Error('The public asset folder must be a local directory.');
 const root=fs.realpathSync.native(folder);
 return {async fetch(req){
  const missing=()=>new Response('Not found',{status:404});
  try{
   const pathname=new URL(req.url).pathname,pathnameDecoded=decodeURIComponent(pathname==='/'?'/index.html':pathname);
   if(/[\\:]/.test(pathnameDecoded)||pathnameDecoded.split('/').some(part=>part.startsWith('.')))return missing();
   const candidate=path.resolve(root,'.'+pathnameDecoded),type=mime[path.extname(candidate)];
   if(!type||!candidate.startsWith(root+path.sep))return missing();
   const actual=await realpath(candidate);
   if(actual!==candidate||!(await fs.promises.stat(actual)).isFile())return missing();
   return new Response(await fs.promises.readFile(actual),{headers:{'Content-Type':type}});
  }catch(error){if(error instanceof URIError||['ENOENT','EINVAL','ENOTDIR'].includes(error.code))return missing();throw error;}
 }};
}
