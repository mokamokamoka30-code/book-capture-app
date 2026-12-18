const DB='book-capture-v1', STORE='jobs', DB_VERSION=1;
let db, photos=[], currentId='';
const $=id=>document.getElementById(id);
const book=$('book'), area=$('area'), staff=$('staff'), thumbs=$('thumbs');
const STAFF_KEY='book-capture-last-staff';
try{staff.value=localStorage.getItem(STAFF_KEY)||''}catch(e){}
staff.addEventListener('input',()=>{try{localStorage.setItem(STAFF_KEY,staff.value)}catch(e){}});

function openDB(){return new Promise((ok,no)=>{const r=indexedDB.open(DB,DB_VERSION);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(STORE))r.result.createObjectStore(STORE,{keyPath:'id'})};r.onsuccess=()=>{db=r.result;ok(r.result)};r.onerror=()=>no(r.error)})}
function store(mode='readonly'){return db.transaction(STORE,mode).objectStore(STORE)}
function getJob(id){return new Promise((ok,no)=>{const r=store().get(id);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
function putJob(x){return new Promise((ok,no)=>{const r=store('readwrite').put(x);r.onsuccess=()=>ok();r.onerror=()=>no(r.error)})}
function getAll(){return new Promise((ok,no)=>{const r=store().getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
function clean(s){return String(s||'').trim().replace(/[\\/:*?"<>|]/g,'_').replace(/\s+/g,' ').replace(/[. ]+$/,'').slice(0,80)}
function jobId(){return clean(book.value)}
function folderName(){return clean(book.value)+clean(area.value)}
function render(){
 thumbs.innerHTML='';$('count').textContent=photos.length;
 photos.forEach((blob,i)=>{const d=document.createElement('div');d.className='thumb';const im=document.createElement('img');const u=URL.createObjectURL(blob);im.src=u;im.onload=()=>URL.revokeObjectURL(u);const sm=document.createElement('small');sm.textContent=`${i+1}枚目`;const b=document.createElement('button');b.textContent='×';b.setAttribute('aria-label',`${i+1}枚目を削除`);b.onclick=async()=>{photos.splice(i,1);await persist('撮影中');render()};d.append(im,sm,b);thumbs.append(d)});
}
function currentRecord(state='撮影中'){return {id:jobId(),area:area.value.trim(),staff:staff.value.trim(),folder:folderName(),photos,updated:new Date().toISOString(),state}}
async function persist(state='撮影中'){
 if(!jobId())return;
 const rec=currentRecord(state);await putJob(rec);
 $('saveStatus').textContent=`端末内に保存済み：${rec.folder}／${photos.length}枚`;
}
async function loadJob(){
 const id=jobId();if(!id){alert('冊子番号を入力してください');return}
 const j=await getJob(id);
 if(!j){photos=[];currentId=id;render();$('saveStatus').textContent='新しい冊子です。写真を撮影してください。';return}
 area.value=j.area||'';staff.value=j.staff||'';photos=j.photos||[];currentId=id;render();
 $('saveStatus').textContent=`保存済みデータを再開しました：${j.folder||id}／${photos.length}枚`;
}
async function decodeToJpeg(file){
 let bitmap=null, source=null, revoke=null;
 try{
  if('createImageBitmap' in window){bitmap=await createImageBitmap(file);source=bitmap}
  else {const u=URL.createObjectURL(file);revoke=u;source=await new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>rej(Error('画像を読み込めません'));im.src=u})}
  const w=source.width,h=source.height,max=1800,scale=Math.min(1,max/Math.max(w,h));
  const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));
  c.getContext('2d',{alpha:false}).drawImage(source,0,0,c.width,c.height);
  const blob=await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('JPEG変換に失敗しました')),'image/jpeg',0.84));
  if(!blob)throw Error('JPEG変換に失敗しました');return blob;
 }finally{if(bitmap)bitmap.close();if(revoke)URL.revokeObjectURL(revoke)}
}
async function addFiles(files){
 if(!jobId()){alert('先に冊子番号を入力してください');return}
 if(!area.value.trim()){alert('大字小字を入力してください');return}
 if(!staff.value.trim()){alert('撮影担当者を入力してください');return}
 for(const f of files){
  if(!f.type.startsWith('image/'))continue;
  try{
   const jpeg=await decodeToJpeg(f);photos.push(jpeg);
   await persist('撮影中');render();
  }catch(e){alert(`写真を保存できませんでした：${e.message}`)}
 }
 $('saveStatus').textContent=`保存しました：${folderName()}／${photos.length}枚`;
}
$('camera').onchange=async e=>{await addFiles([...e.target.files]);e.target.value=''};
$('gallery').onchange=async e=>{await addFiles([...e.target.files]);e.target.value=''};
$('loadBook').onclick=loadJob;
$('newBook').onclick=()=>{book.value='';area.value='';photos=[];currentId='';render();$('saveStatus').textContent='新しい冊子の情報を入力してください。担当者名は前回の入力を引き継ぎます。'};
[book,area,staff].forEach(el=>el.addEventListener('change',async()=>{if(jobId()&&jobId()===currentId)await persist('撮影中')}));
$('clear').onclick=async()=>{if(!jobId())return;if(confirm('この冊子の写真をすべて削除しますか？')){photos=[];await persist('撮影中');render()}};

$('deleteAll').onclick=async()=>{
 try{
  const all=await getAll();
  const total=all.reduce((n,j)=>n+(j.photos?.length||0),0);
  if(!all.length){alert('削除する保存済み冊子はありません。');return}
  const typed=prompt(`保存済みの全冊子を削除します。\n対象：${all.length}冊・${total}枚\n\nPCへの転送・保存確認が済んでいる場合のみ、\n「全件削除」と入力してください。`);
  if(typed!=='全件削除'){alert('削除を中止しました。');return}
  await new Promise((resolve,reject)=>{
   const tx=db.transaction(STORE,'readwrite');
   tx.objectStore(STORE).clear();
   tx.oncomplete=()=>resolve();
   tx.onerror=()=>reject(tx.error||new Error('削除に失敗しました'));
   tx.onabort=()=>reject(tx.error||new Error('削除が中止されました'));
  });
  photos=[];currentId='';book.value='';area.value='';render();
  $('saveStatus').textContent='保存済み冊子を全件削除しました。担当者名は保持しています。';
  await renderBooks();
  alert(`削除しました。\n${all.length}冊・${total}枚\n担当者名は保持されています。`);
 }catch(e){alert('一括削除に失敗しました：'+e.message)}
};

$('save').onclick=async()=>{
 if(!jobId()||!area.value.trim()||!staff.value.trim()){alert('冊子番号・大字小字・撮影担当者を入力してください');return}
 if(!photos.length){alert('写真を1枚以上撮影してください');return}
 await persist('撮影完了');await renderBooks();alert(`${folderName()} を端末内に保存しました。`);
};
async function renderBooks(){
 const all=(await getAll()).sort((a,b)=>a.id.localeCompare(b.id,'ja'));
 const total=all.reduce((n,j)=>n+(j.photos?.length||0),0);
 $('totalStatus').textContent=`保存冊子数：${all.length}冊\n写真合計：${total}枚`;
 $('bookList').innerHTML='';
 all.forEach(j=>{
  const row=document.createElement('div');row.className='bookrow';
  const info=document.createElement('div');info.style.minWidth='0';
  const name=document.createElement('div');name.className='bookname';name.textContent=j.folder||`${j.id}${j.area||''}`;
  const meta=document.createElement('div');meta.className='bookmeta';meta.textContent=`冊子番号 ${j.id} ／ ${j.photos?.length||0}枚`;
  info.append(name,meta);
  const actions=document.createElement('div');actions.style.display='flex';actions.style.gap='6px';
  const btn=document.createElement('button');btn.className='secondary';btn.textContent='開く';
  btn.onclick=async()=>{book.value=j.id;area.value=j.area||'';staff.value=j.staff||'';await loadJob();window.scrollTo({top:0,behavior:'smooth'})};
  const exportBtn=document.createElement('button');exportBtn.className='primary';exportBtn.textContent='この冊子を保存';exportBtn.style.width='auto';exportBtn.style.padding='8px 10px';exportBtn.style.fontSize='12px';
  exportBtn.onclick=()=>exportOneBook(j,exportBtn);
  actions.append(btn,exportBtn);row.append(info,actions);$('bookList').append(row);
 });
}

async function exportOneBook(j,button){
 const original=button.textContent;button.disabled=true;button.textContent='作成中…';
 try{
  const folder=clean(j.folder||`${j.id}${j.area||''}`);
  const entries=[];
  for(let i=0;i<(j.photos||[]).length;i++){
   const photo=j.photos[i];
   if(!(photo instanceof Blob))throw new Error(`${i+1}枚目の写真データ形式を確認できません`);
   const ext=photo.type==='image/png'?'png':photo.type==='image/webp'?'webp':'jpg';
   entries.push({name:`${folder}/page_${String(i+1).padStart(3,'0')}.${ext}`,blob:photo});
  }
  if(!entries.length)throw new Error('この冊子に写真がありません');
  const manifest={book_id:j.id,area_name:j.area||'',staff:j.staff||'',captured_at:j.updated||'',photo_count:entries.length,state:j.state||'saved'};
  entries.push({name:`${folder}/manifest.json`,blob:new Blob([JSON.stringify(manifest,null,2)],{type:'application/json'})});
  const zip=await zipStore(entries);const url=URL.createObjectURL(zip);const a=document.createElement('a');
  a.href=url;a.download=`${folder}.zip`;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),120000);
  button.textContent='保存開始';
  $('exportStatus').textContent=`${folder}：${entries.length-1}枚のZIP保存を開始しました。ファイルアプリで確認してください。元データは削除していません。`;
 }catch(e){alert('この冊子の書き出しに失敗しました：'+e.message);button.textContent=original}
 finally{button.disabled=false}
}

function enc(s){return new TextEncoder().encode(s)}
function u16(n){return [n&255,(n>>>8)&255]}
function u32(n){return [n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255]}
function concat(parts){const n=parts.reduce((a,b)=>a+b.length,0),o=new Uint8Array(n);let p=0;for(const x of parts){o.set(x,p);p+=x.length}return o}
const crcTable=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);t[n]=c>>>0}return t})();
function crc32(b){let c=0xffffffff;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0}
async function zipStore(entries){
 const local=[],central=[];let offset=0;
 for(const e of entries){
  const name=enc(e.name),data=new Uint8Array(await e.blob.arrayBuffer()),crc=crc32(data),flag=0x0800;
  const h=new Uint8Array([...u32(0x04034b50),...u16(20),...u16(flag),...u16(0),...u16(0),...u16(0),...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),...u16(0)]);
  local.push(h,name,data);
  const c=new Uint8Array([...u32(0x02014b50),...u16(20),...u16(20),...u16(flag),...u16(0),...u16(0),...u16(0),...u32(crc),...u32(data.length),...u32(data.length),...u16(name.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(offset)]);
  central.push(c,name);offset+=h.length+name.length+data.length;
 }
 const l=concat(local),c=concat(central),end=new Uint8Array([...u32(0x06054b50),...u16(0),...u16(0),...u16(entries.length),...u16(entries.length),...u32(c.length),...u32(l.length),...u16(0)]);
 return new Blob([l,c,end],{type:'application/zip'});
}
$('export').onclick=async()=>{
 const btn=$('export');btn.disabled=true;$('exportStatus').textContent='ZIPを作成しています。画面を閉じずにお待ちください。';
 try{
  if(jobId()&&photos.length)await persist('撮影中');
  const all=await getAll();if(!all.length){alert('保存済みの冊子がありません');return}
  const entries=[];
  for(const j of all){
   const folder=clean(j.folder||`${j.id}${j.area||''}`);
   for(let i=0;i<(j.photos||[]).length;i++){
    entries.push({name:`${folder}/page_${String(i+1).padStart(3,'0')}.jpg`,blob:j.photos[i]});
   }
   const manifest={book_id:j.id,area_name:j.area||'',staff:j.staff||'',captured_at:j.updated||'',photo_count:(j.photos||[]).length,state:j.state||'saved'};
   entries.push({name:`${folder}/manifest.json`,blob:new Blob([JSON.stringify(manifest,null,2)],{type:'application/json'})});
  }
  if(!entries.length){alert('書き出す写真がありません');return}
  const zip=await zipStore(entries),url=URL.createObjectURL(zip),a=document.createElement('a');
  a.href=url;a.download=`冊子写真_${new Date().toISOString().slice(0,10)}.zip`;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),120000);
  const count=all.reduce((n,j)=>n+(j.photos?.length||0),0);
  $('exportStatus').textContent=`ZIP作成完了：${all.length}冊・${count}枚。iPhoneの「ファイル」アプリのダウンロード先を確認してください。転送とPC側の確認が終わるまで、iPhone内の元データは削除しないでください。`;
 }catch(e){console.error(e);alert('ZIP作成に失敗しました：'+e.message)}
 finally{btn.disabled=false}
};
$('storage').onclick=async()=>{
 let msg='端末内データベースを使用しています。';
 try{if(navigator.storage?.estimate){const q=await navigator.storage.estimate();msg+=`\n使用量：約${Math.round((q.usage||0)/1024/1024)}MB\n利用可能目安：約${Math.round((q.quota||0)/1024/1024)}MB`;}
 if(navigator.storage?.persist){const p=await navigator.storage.persist();msg+=`\n永続保存の要求：${p?'許可':'未許可（Safariの管理対象）'}`;}
 }catch(e){msg+='\n容量情報を取得できませんでした。'}
 alert(msg);
};
(async()=>{
 try{
  db=await openDB();
  try{if(navigator.storage?.persist)await navigator.storage.persist()}catch(e){}
  await renderBooks();
  if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(e=>console.warn('SW',e));
 }catch(e){$('totalStatus').textContent='端末内保存を開始できません：'+e.message}
})();
