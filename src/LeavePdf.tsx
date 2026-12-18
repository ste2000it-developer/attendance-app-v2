import {useEffect,useRef,useState} from 'react';
import type {PDFDocumentProxy} from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

export default function LeavePdf({blob}:{blob:Blob}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const [pdf,setPdf]=useState<PDFDocumentProxy>();
  const [page,setPage]=useState(1);
  const [error,setError]=useState('');
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    let closed=false;
    let dispose: (()=>void)|undefined;
    void (async()=>{
      const [lib,data]=await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'),blob.arrayBuffer()]);
      if(closed)return;
      lib.GlobalWorkerOptions.workerSrc=workerUrl;
      const task=lib.getDocument({data,isEvalSupported:false,stopAtErrors:true});
      dispose=()=>{void task.destroy()};
      const doc=await task.promise;
      if(!closed)setPdf(doc);
    })().catch(e=>{if(!closed)setError(e?.name==='PasswordException'?'ไฟล์มีรหัสผ่าน กรุณาดาวน์โหลดเพื่อเปิด':'แสดง PDF ไม่ได้ กรุณาเปิดไฟล์หรือดาวน์โหลดด้านล่าง')});
    return ()=>{closed=true;dispose?.()};
  },[blob]);
  useEffect(()=>{
    const el=canvas.current;
    if(!pdf||!el)return;
    let closed=false;
    let cancel:(()=>void)|undefined;
    setReady(false);
    void pdf.getPage(page).then(async p=>{
      if(closed)return;
      const base=p.getViewport({scale:1});
      const viewport=p.getViewport({scale:Math.min(1400/base.width,2000/base.height)});
      el.width=Math.ceil(viewport.width);
      el.height=Math.ceil(viewport.height);
      const render=p.render({canvas:el,viewport});
      cancel=()=>render.cancel();
      await render.promise;
      if(!closed)setReady(true);
    }).catch(()=>{if(!closed)setError('แสดงหน้านี้ไม่ได้ กรุณาดาวน์โหลด PDF')});
    return ()=>{closed=true;cancel?.()};
  },[pdf,page]);
  return <div className="leave-pdf">
    {error?<p role="alert">{error}</p>:!ready&&<p role="status">กำลังเปิด PDF…</p>}
    <canvas ref={canvas} hidden={!ready||!!error} aria-label={'เอกสาร PDF หน้า '+page}/>
    {pdf&&pdf.numPages>1&&<div>
      <button type="button" className="hr-leave-action" disabled={page===1} onClick={()=>{setError('');setPage(page-1)}}>ก่อนหน้า</button>
      <span aria-live="polite">{page} / {pdf.numPages}</span>
      <button type="button" className="hr-leave-action" disabled={page===pdf.numPages} onClick={()=>{setError('');setPage(page+1)}}>ถัดไป</button>
    </div>}
  </div>;
}
