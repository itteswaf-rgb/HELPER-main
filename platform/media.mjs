export const evidenceLimit=8*1024*1024;
export const evidenceTypes=['image/jpeg','image/png','video/mp4','video/webm'];
export const evidenceKey=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(id);
const dimensions=(width,height)=>width>0&&height>0&&width*height<=40_000_000;
const signature=(bytes,offset,expected)=>expected.every((value,index)=>bytes[offset+index]===value);

function png(view){
 if(view.byteLength<45||view.getUint32(8)!==13||view.getUint32(12)!==0x49484452
  ||!dimensions(view.getUint32(16),view.getUint32(20)))return false;
 let imageData=false;
 for(let offset=33;offset+12<=view.byteLength;){
  const size=view.getUint32(offset),type=view.getUint32(offset+4);
  offset+=size+12;
  if(offset>view.byteLength)return false;
  if(type===0x49444154&&size>0)imageData=true;
  if(type===0x49454e44)return imageData&&size===0&&offset===view.byteLength;
 }
 return false;
}

function jpeg(bytes,view){
 let frame=false,scan=false,inScan=false;
 for(let offset=2;offset<bytes.length;){
  if(bytes[offset++]!==255){if(inScan)continue;return false;}
  while(bytes[offset]===255)offset++;
  const marker=bytes[offset++];
  if(inScan&&(marker===0||(marker>=0xd0&&marker<=0xd7)))continue;
  if(marker===0xd9)return frame&&scan&&offset===bytes.length;
  if(offset+2>bytes.length||marker===0||marker===0xd8)return false;
  const size=view.getUint16(offset);
  if(size<2||offset+size>bytes.length)return false;
  if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker)){
   if(size<8||!dimensions(view.getUint16(offset+5),view.getUint16(offset+3)))return false;
   frame=true;
  }
  inScan=marker===0xda;
  if(inScan){if(!frame||size<6)return false;scan=true;}
  offset+=size;
 }
 return false;
}

function* boxes(view,start,end){
 while(start+8<=end){
  const length=view.getUint32(start),type=view.getUint32(start+4);
  const header=length===1?16:8;
  if(start+header>end)return;
  const size=length===1?Number(view.getBigUint64(start+8)):length===0?end-start:length;
  if(size<header||size>end-start)return;
  const next=start+size;
  yield {type,body:start+header,end:next};
  start=next;
 }
}
function mp4(view){
 let type=false,track=false,data=false,end=0;
 for(const box of boxes(view,0,view.byteLength)){
  end=box.end;
  if(box.type===0x66747970&&box.end-box.body>=8&&(box.end-box.body)%4===0)type=true;
  if(box.type===0x6d6f6f76)for(const child of boxes(view,box.body,box.end)){
   if(child.type===0x7472616b&&child.end>child.body)track=true;
  }
  if(box.type===0x6d646174&&box.end>box.body)data=true;
 }
 return type&&track&&data&&end===view.byteLength;
}

function vint(bytes,start,end,isId){
 const first=bytes[start];if(!first||start>=end)return null;
 let width=1,mask=128;
 while(!(first&mask)){width++;mask>>=1;}
 if(start+width>end||(isId&&width>4))return null;
 let value=isId?first:first&(mask-1),unknown=!isId&&value===mask-1;
 for(let i=start+1;i<start+width;i++){
  value=value*256+bytes[i];unknown=unknown&&bytes[i]===255;
 }
 return {value,unknown,next:start+width};
}
function element(bytes,start,end){
 const id=vint(bytes,start,end,true);if(!id)return null;
 const size=vint(bytes,id.next,end,false);if(!size)return null;
 const next=size.unknown?end:size.next+size.value;
 if(next>end||!Number.isSafeInteger(next))return null;
 return {id:id.value,start:size.next,end:next,unknown:size.unknown};
}
function webm(bytes){
 const header=element(bytes,0,bytes.length);
 if(!header||header.id!==0x1a45dfa3||header.unknown)return false;
 let type=false;
 for(let offset=header.start;offset<header.end;){
  const child=element(bytes,offset,header.end);if(!child||child.unknown)return false;
  if(child.id===0x4282&&child.end-child.start===4&&signature(bytes,child.start,[119,101,98,109]))type=true;
  offset=child.end;
 }
 const segment=element(bytes,header.end,bytes.length);
 if(!type||!segment||segment.id!==0x18538067||segment.end!==bytes.length)return false;
 let tracks=false,cluster=false;
 for(let offset=segment.start;offset<segment.end;){
  const child=element(bytes,offset,segment.end);
  if(!child||(child.unknown&&child.id!==0x1f43b675))return false;
  if(child.id===0x1654ae6b&&child.end>child.start)tracks=true;
  if(child.id===0x1f43b675&&child.end>child.start)cluster=true;
  offset=child.end;
 }
 return tracks&&cluster;
}

export function mediaType(bytes){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(signature(bytes,0,[137,80,78,71,13,10,26,10]))return png(view)?'image/png':null;
 if(signature(bytes,0,[255,216]))return jpeg(bytes,view)?'image/jpeg':null;
 if(signature(bytes,0,[26,69,223,163]))return webm(bytes)?'video/webm':null;
 return mp4(view)?'video/mp4':null;
}
