import {useEffect,useRef,useState} from 'react';
import {getStorage,ref,getBlob,uploadBytesResumable,deleteObject} from 'firebase/storage';
import {firebaseApp,auth} from './firebase';

const storage=getStorage(firebaseApp);
const limit=512*1024;
const photoRef=(uid:string)=>ref(storage,'profilePhotos/'+uid+'/avatar.jpg');
function code(error:unknown){return typeof error==='object'&&error!==null&&'code' in error?String(error.code):'';}
function message(error:unknown){
 if(code(error)==='storage/unauthorized')return 'ยังไม่มีสิทธิ์จัดการรูปโปรไฟล์ กรุณาติดต่อผู้ดูแลระบบ';
 return error instanceof Error&& !code(error)?error.message:'จัดการรูปโปรไฟล์ไม่สำเร็จ กรุณาลองใหม่';
}
export async function compressProfilePhoto(file:File):Promise<Blob>{
 if(file.size===0||file.size>15*1024*1024)throw new Error('กรุณาเลือกรูปขนาดไม่เกิน 15 MB');
 const url=URL.createObjectURL(file);
 try{
   const image=new Image();
   await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error('ไม่สามารถเปิดรูปนี้ได้ กรุณาเลือก JPG หรือ PNG'));image.src=url;});
   const size=Math.min(image.naturalWidth,image.naturalHeight);
   if(size<1)throw new Error('รูปภาพไม่ถูกต้อง');
   const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;
   const ctx=canvas.getContext('2d');if(!ctx)throw new Error('อุปกรณ์ไม่รองรับการปรับขนาดรูป');
   ctx.fillStyle='#ffffff';ctx.fillRect(0,0,512,512);
   ctx.drawImage(image,(image.naturalWidth-size)/2,(image.naturalHeight-size)/2,size,size,0,0,512,512);
   for(const quality of [.85,.7,.5]){
     const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
     if(blob&&blob.size>0&&blob.size<=limit)return blob;
   }
   throw new Error('ไม่สามารถย่อรูปภาพได้');
 }finally{URL.revokeObjectURL(url);}
}
export function useProfilePhoto(uid:string|undefined,simulation=false){
 uid=simulation?'sandbox':uid;
 const [photo,setPhoto]=useState<{uid:string;blob:Blob}|null>(null);
 const [url,setUrl]=useState<{uid:string;value:string}|null>(null);
 const [busy,setBusy]=useState(false);
 const [note,setNote]=useState('');
 const sequence=useRef(0),lock=useRef(false);
 const mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{
   const ticket=++sequence.current;setPhoto(null);setNote('');setBusy(false);lock.current=false;
   if(!uid||simulation)return;
   void getBlob(photoRef(uid),limit).then(blob=>{if(sequence.current===ticket)setPhoto({uid,blob});}).catch(error=>{
     if(sequence.current===ticket&&code(error)!=='storage/object-not-found')setNote('ยังไม่สามารถโหลดรูปโปรไฟล์ได้');
   });
   return()=>{sequence.current++;};
 },[uid,simulation]);
 useEffect(()=>{
   if(!photo){setUrl(null);return;}
   const value=URL.createObjectURL(photo.blob);setUrl({uid:photo.uid,value});return()=>URL.revokeObjectURL(value);
 },[photo]);
 const act=async(work:(owner:string,ticket:number)=>Promise<void>)=>{
   if(!uid||lock.current||(!simulation&&auth.currentUser?.uid!==uid))return;
   lock.current=true;setBusy(true);setNote('');const ticket=++sequence.current;
   try{await work(uid,ticket);}catch(e){if(mounted.current&&sequence.current===ticket)setNote(message(e));}
   finally{if(sequence.current===ticket){lock.current=false;if(mounted.current)setBusy(false);}}
 };
 const save=(file:File)=>act(async(owner,ticket)=>{
   setNote('กำลังเตรียมรูป...');
   const blob=await compressProfilePhoto(file);
   if(simulation){if(mounted.current&&sequence.current===ticket){setPhoto({uid:owner,blob});setNote('บันทึกรูปทดลองแล้ว · ไม่ได้อัปโหลด');}return;}
   if(auth.currentUser?.uid!==owner)throw new Error('บัญชีเปลี่ยน กรุณาลองใหม่');
   if(mounted.current&&sequence.current===ticket)setNote('กำลังบันทึกรูป...');
   const task=uploadBytesResumable(photoRef(owner),blob,{contentType:'image/jpeg',cacheControl:'private, max-age=0'});
   const timer=window.setTimeout(()=>task.cancel(),30000);
   try{await task;}finally{window.clearTimeout(timer);}
   if(mounted.current&&sequence.current===ticket){setPhoto({uid:owner,blob});setNote('บันทึกรูปโปรไฟล์แล้ว');}
 });
 const remove=()=>act(async(owner,ticket)=>{
   if(simulation){if(mounted.current&&sequence.current===ticket){setPhoto(null);setNote('ลบรูปทดลองแล้ว');}return;}
   try{await deleteObject(photoRef(owner));}catch(e){if(code(e)!=='storage/object-not-found')throw e;}
   if(mounted.current&&sequence.current===ticket){setPhoto(null);setNote('ลบรูปโปรไฟล์แล้ว');}
 });
 return {enabled:!!uid,url:url&&url.uid===uid?url.value:null,busy,note,save,remove};
}
