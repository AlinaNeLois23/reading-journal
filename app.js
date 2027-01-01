const DB_NAME = "reading-journal-alina";
const DB_VERSION = 1;
const STORE = "books";
const $ = id => document.getElementById(id);
const statusNames = {want:"Хочу прочитать",reading:"Читаю сейчас",finished:"Прочитано",paused:"Отложено",abandoned:"Брошено"};
let db;
let books = [];
let activeBookId = null;

function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,DB_VERSION);req.onupgradeneeded=()=>{const d=req.result;if(!d.objectStoreNames.contains(STORE)){const s=d.createObjectStore(STORE,{keyPath:"id"});s.createIndex("updatedAt","updatedAt")}};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
function allBooks(){return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,"readonly");const req=tx.objectStore(STORE).getAll();req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error)})}
function putBook(book){return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).put(book);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
function removeBook(id){return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,"readwrite");tx.objectStore(STORE).delete(id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
function esc(s=""){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function pct(b){return b.totalPages>0?Math.min(100,Math.round((b.currentPage||0)/b.totalPages*100)):0}
function fmtDate(d){if(!d)return "Не указана";const x=new Date(`${d}T00:00:00`);return Number.isNaN(x.getTime())?"Не указана":x.toLocaleDateString("ru-RU")}
function todayISO(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`}
function toggleLibraryView(detail){[...document.querySelector("main.shell").children].forEach(el=>{if(el.id==="bookDetail")el.hidden=!detail;else el.hidden=detail})}
function showLibrary(){activeBookId=null;toggleLibraryView(false);window.scrollTo(0,0)}
function updateStats(){const finished=books.filter(b=>b.status==="finished").length;const pages=books.reduce((n,b)=>n+(Number(b.currentPage)||0),0);const reading=books.filter(b=>b.status==="reading").length;const rated=books.filter(b=>Number(b.rating)>0);$("statFinished").textContent=finished;$("statPages").textContent=pages.toLocaleString("ru-RU");$("statReading").textContent=reading;$("statRating").textContent=rated.length?(rated.reduce((n,b)=>n+Number(b.rating),0)/rated.length).toFixed(1):"—";const goal=Math.max(1,Number(localStorage.getItem("readingGoal")||30));$("goalInput").value=goal;$("goalHeading").textContent=`Цель на ${new Date().getFullYear()} год`;$("goalText").textContent=`${finished} из ${goal} книг уже прочитано`;const p=Math.min(100,Math.round(finished/goal*100));$("goalFill").style.width=p+"%";$("goalPercent").textContent=p+"%"}
let calendarMonth=new Date(new Date().getFullYear(),new Date().getMonth(),1);
let selectedReadingDate=todayISO();
function dateISO(date){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`}
function addProgressHistory(oldBook,newBook){
  if(!oldBook)return;
  const before=Math.max(0,Number(oldBook.currentPage)||0),after=Math.max(0,Number(newBook.currentPage)||0);
  if(after<=before)return;
  const date=todayISO(),history=Array.isArray(newBook.readingHistory)?newBook.readingHistory.slice():[];
  let entry=history.find(x=>x.date===date);
  if(entry){entry.pages=(Number(entry.pages)||0)+(after-before);entry.to=after;entry.updatedAt=Date.now();}
  else history.push({date,pages:after-before,from:before,to:after,updatedAt:Date.now()});
  newBook.readingHistory=history;
}
function allHistory(){const rows=[];for(const b of books){for(const h of (Array.isArray(b.readingHistory)?b.readingHistory:[])){const pages=Math.max(0,Number(h.pages)||0);if(h.date&&pages>0)rows.push({date:h.date,pages,bookId:b.id,title:b.title,author:b.author,cover:b.cover})}}return rows}
function renderCalendar(){
  const history=allHistory(),byDate=new Map();history.forEach(h=>byDate.set(h.date,(byDate.get(h.date)||0)+h.pages));
  const total=history.reduce((n,h)=>n+h.pages,0),active=[...byDate.keys()].sort();
  $("historyPagesTotal").textContent=total.toLocaleString("ru-RU");$("historyActiveDays").textContent=active.length;
  let streak=0,probe=new Date();let key=dateISO(probe);if(!byDate.has(key)){probe.setDate(probe.getDate()-1);key=dateISO(probe)}while(byDate.has(key)&&streak<3660){streak++;probe.setDate(probe.getDate()-1);key=dateISO(probe)}$("historyStreak").textContent=streak;
  const year=calendarMonth.getFullYear(),month=calendarMonth.getMonth();$("calendarMonthTitle").textContent=calendarMonth.toLocaleDateString("ru-RU",{month:"long",year:"numeric"});
  const first=new Date(year,month,1),offset=(first.getDay()+6)%7,days=new Date(year,month+1,0).getDate();let cells="";
  for(let i=0;i<offset;i++)cells+='<span class="calendar-blank" aria-hidden="true"></span>';
  for(let day=1;day<=days;day++){const d=new Date(year,month,day),iso=dateISO(d),pages=byDate.get(iso)||0;cells+=`<button type="button" class="calendar-day${pages?' has-reading':''}${iso===selectedReadingDate?' selected':''}${iso===todayISO()?' is-today':''}" data-date="${iso}" aria-label="${day} ${calendarMonth.toLocaleDateString('ru-RU',{month:'long'})}${pages?`, прочитано ${pages} страниц`:''}" aria-pressed="${iso===selectedReadingDate}"><span>${day}</span>${pages?`<small>${pages}</small>`:''}</button>`}
  $("calendarDays").innerHTML=cells;$("calendarDays").querySelectorAll("[data-date]").forEach(el=>el.addEventListener("click",()=>{selectedReadingDate=el.dataset.date;renderCalendar()}));
  const dateObj=new Date(`${selectedReadingDate}T00:00:00`),dayRows=history.filter(h=>h.date===selectedReadingDate),dayTotal=dayRows.reduce((n,h)=>n+h.pages,0);
  $("selectedDayTitle").textContent=dateObj.toLocaleDateString("ru-RU",{day:"numeric",month:"long",year:"numeric"});$("selectedDayTotal").textContent=`${dayTotal} ${plural(dayTotal,["страница","страницы","страниц"])}`;
  $("selectedDayBooks").innerHTML=dayRows.length?dayRows.map(h=>`<div class="day-book-row"><div><strong>${esc(h.title)}</strong><span>${esc(h.author||"Автор не указан")}</span></div><b>+${h.pages}</b></div>`).join(""):'<p class="muted">В этот день записей пока нет.</p>';
}
function splitList(value){return String(value||"").split(",").map(x=>x.trim()).filter(Boolean).filter((x,i,a)=>a.findIndex(y=>y.toLocaleLowerCase()===x.toLocaleLowerCase())===i)}
function renderFilterOptions(){const tagSelect=$("tagFilter"),collectionSelect=$("collectionFilter"),tagValue=tagSelect.value,collectionValue=collectionSelect.value;const tags=[...new Set(books.flatMap(b=>Array.isArray(b.tags)?b.tags:[]))].sort((a,b)=>a.localeCompare(b,"ru"));const collections=[...new Set(books.flatMap(b=>Array.isArray(b.collections)?b.collections:[]))].sort((a,b)=>a.localeCompare(b,"ru"));tagSelect.innerHTML='<option value="all">Все теги</option>'+tags.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join("");collectionSelect.innerHTML='<option value="all">Все подборки</option>'+collections.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join("");tagSelect.value=tags.includes(tagValue)?tagValue:"all";collectionSelect.value=collections.includes(collectionValue)?collectionValue:"all"}
function render(){renderFilterOptions();const q=$("searchInput").value.trim().toLowerCase(),filter=$("statusFilter").value,sort=$("sortSelect").value,tagFilter=$("tagFilter").value,collectionFilter=$("collectionFilter").value;let shown=books.filter(b=>(filter==="all"||b.status===filter)&&(tagFilter==="all"||(b.tags||[]).includes(tagFilter))&&(collectionFilter==="all"||(b.collections||[]).includes(collectionFilter))&&(`${b.title} ${b.author} ${b.genre} ${b.seriesTitle||""} ${(b.tags||[]).join(" ")} ${(b.collections||[]).join(" ")}`).toLowerCase().includes(q));shown.sort((a,b)=>{
  if(sort==="title")return a.title.localeCompare(b.title,"ru");
  if(sort==="rating")return (Number(b.rating)||0)-(Number(a.rating)||0);
  if(sort==="series"){
    const as=a.bookType==="series"?(a.seriesTitle||"Без названия серии"):"Я — самостоятельная книга";
    const bs=b.bookType==="series"?(b.seriesTitle||"Без названия серии"):"Я — самостоятельная книга";
    const bySeries=as.localeCompare(bs,"ru");if(bySeries)return bySeries;
    const an=Number(String(a.seriesNumber??"").replace(",", ".")),bn=Number(String(b.seriesNumber??"").replace(",", "."));
    if(a.seriesNumber!==""&&a.seriesNumber!=null&&b.seriesNumber!==""&&b.seriesNumber!=null&&Number.isFinite(an)&&Number.isFinite(bn)&&an!==bn)return an-bn;
    return a.title.localeCompare(b.title,"ru");
  }
  return (b.updatedAt||0)-(a.updatedAt||0);
});$("bookCount").textContent=`${books.length} ${plural(books.length,["книга","книги","книг"])}`;$("emptyState").hidden=books.length>0;$("bookGrid").innerHTML=shown.map(b=>{const progress=pct(b);const cover=b.cover?`<img class="cover" src="${esc(b.cover)}" alt="Обложка: ${esc(b.title)}" loading="lazy" onerror="this.outerHTML='<div class=&quot;cover cover-placeholder&quot;>Ч</div>'">`:`<div class="cover cover-placeholder">Ч</div>`;const series=b.bookType==="series"&&b.seriesTitle?`<span class="series-mini">${esc(b.seriesTitle)}${b.seriesNumber!==""&&b.seriesNumber!=null?` · № ${esc(b.seriesNumber)}`:""}</span>`:"";return `<article class="book-card" data-id="${esc(b.id)}" tabindex="0" role="button" aria-label="Открыть книгу ${esc(b.title)}">${cover}<div class="book-info"><h3>${esc(b.title)}</h3><p class="author">${esc(b.author||"Автор не указан")}</p>${series}<span class="status-pill status-${b.status}">${statusNames[b.status]||"Статус не указан"}</span>${b.totalPages?`<div class="progress-meta"><span>${b.currentPage||0} / ${b.totalPages} стр.</span><span>${progress}%</span></div><div class="progress-track"><div style="width:${progress}%"></div></div>`:""}<div class="card-tags">${(b.tags||[]).slice(0,3).map(t=>`<span class="mini-tag">${esc(t)}</span>`).join("")}</div><div class="card-bottom"><span>${esc(b.genre||"Без жанра")}</span><span class="rating">${b.rating?`★ ${b.rating}/10`:""}</span></div></div></article>`}).join("");$("bookGrid").querySelectorAll(".book-card").forEach(el=>{const open=()=>showBook(el.dataset.id);el.addEventListener("click",open);el.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();open()}})});renderNotes();renderCurrentlyReading();updateStats();renderCalendar();if(activeBookId)renderBookDetail(activeBookId)}
function renderCurrentlyReading(){
  const list=books.filter(b=>b.status==="reading").sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
  $("currentReadingCount").textContent=list.length?`${list.length} ${plural(list.length,["книга","книги","книг"])}`:"";
  if(!list.length){$("currentlyReadingList").innerHTML='<p class="current-empty">Пока нет книг со статусом «Читаю сейчас». Измени статус книги в её карточке, и она появится здесь.</p>';return}
  $("currentlyReadingList").innerHTML=list.map(b=>{
    const cover=b.cover?`<img class="current-cover" src="${esc(b.cover)}" alt="" onerror="this.outerHTML='<div class=&quot;current-cover current-cover-placeholder&quot;>Ч</div>'">`:'<div class="current-cover current-cover-placeholder">Ч</div>';
    const progress=pct(b);
    return `<article class="current-book" data-id="${esc(b.id)}">${cover}<div class="current-book-main"><button class="current-book-title" type="button" data-open="${esc(b.id)}">${esc(b.title)}</button><span class="current-book-author">${esc(b.author||"Автор не указан")}</span><div class="current-progress-line"><span>${progress}%</span><span>${Number(b.currentPage)||0} / ${Number(b.totalPages)||"—"} стр.</span></div><div class="progress-track"><div style="width:${progress}%"></div></div></div><div class="current-page-control"><label for="quick-${esc(b.id)}">Сейчас на странице</label><div><input id="quick-${esc(b.id)}" class="quick-page-input" type="number" min="0" max="${Number(b.totalPages)||100000}" value="${Number(b.currentPage)||0}" aria-label="Текущая страница книги ${esc(b.title)}"><button type="button" class="quick-save-button" data-save="${esc(b.id)}">Сохранить</button></div></div></article>`;
  }).join("");
  $("currentlyReadingList").querySelectorAll("[data-open]").forEach(el=>el.addEventListener("click",()=>showBook(el.dataset.open)));
  $("currentlyReadingList").querySelectorAll("[data-save]").forEach(el=>el.addEventListener("click",async()=>{
    const b=books.find(x=>x.id===el.dataset.save);const input=$("quick-"+el.dataset.save);if(!b||!input)return;
    const max=Number(b.totalPages)||100000;const value=Math.max(0,Math.min(Number(input.value)||0,max));const previous={...b};b.currentPage=value;addProgressHistory(previous,b);b.updatedAt=Date.now();
    if(b.totalPages&&value>=b.totalPages){b.status="finished";if(!b.finishDate)b.finishDate=todayISO()}
    await putBook(b);await refresh();
  }));
}
function plural(n,forms){const n10=n%10,n100=n%100;return n100>=11&&n100<=14?forms[2]:n10===1?forms[0]:n10>=2&&n10<=4?forms[1]:forms[2]}
function renderNotes(){const recent=books.filter(b=>b.review||b.quotes||b.notes).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0)).slice(0,3);$("recentNotes").innerHTML=recent.length?recent.map(b=>{const note=b.review||b.notes||b.quotes;return `<div class="recent-item"><strong>${esc(b.title)}</strong><p>${esc(note.slice(0,180))}${note.length>180?"…":""}</p></div>`}).join(""):'<p class="muted">Здесь появятся твои оценки и отзывы.</p>'}
function showBook(id){activeBookId=id;toggleLibraryView(true);renderBookDetail(id);window.scrollTo(0,0)}
function renderBookDetail(id){const b=books.find(x=>x.id===id);if(!b){showLibrary();return}const progress=pct(b);const cover=b.cover?`<img class="detail-cover" src="${esc(b.cover)}" alt="Обложка: ${esc(b.title)}" onerror="this.outerHTML='<div class=&quot;detail-cover cover-placeholder&quot;>Ч</div>'">`:`<div class="detail-cover cover-placeholder">Ч</div>`;const series=b.bookType==="series"?`<div class="detail-series"><span class="detail-label">Книжная серия</span><strong>${esc(b.seriesTitle||"Название серии не указано")}</strong>${b.seriesNumber!==""&&b.seriesNumber!=null?`<span>Книга № ${esc(b.seriesNumber)}</span>`:""}</div>`:`<div class="detail-series"><span class="detail-label">Тип книги</span><strong>Самостоятельная книга</strong></div>`;const section=(title,content)=>`<section class="detail-section"><h3>${title}</h3>${content||'<p class="detail-empty">Пока ничего не добавлено.</p>'}</section>`;const ratingLabels={plot:"Сюжет",characters:"Персонажи",atmosphere:"Атмосфера",style:"Стиль автора",emotion:"Эмоции"};const detailed=Object.entries(ratingLabels).filter(([k])=>Number(b.detailedRatings?.[k])>0).map(([k,label])=>`<div class="rating-detail-row"><span>${label}</span><strong>${esc(b.detailedRatings[k])}/10</strong></div>`).join("");const tagsHtml=(b.tags||[]).map(t=>`<span class="tag-chip">${esc(t)}</span>`).join("");const collectionsHtml=(b.collections||[]).map(t=>`<span class="collection-chip">${esc(t)}</span>`).join("");$("bookDetail").innerHTML=`<div class="detail-top"><button class="quiet-button" id="backToLibrary">← Моя библиотека</button><div class="detail-actions"><button class="primary-button" id="editDetailBook">Редактировать</button></div></div><div class="detail-hero">${cover}<div class="detail-heading"><p class="eyebrow">МОЯ КНИГА</p><h1>${esc(b.title)}</h1><p class="detail-author">${esc(b.author||"Автор не указан")}</p>${series}<div class="detail-tags"><span class="status-pill status-${b.status}">${statusNames[b.status]||"Статус не указан"}</span>${b.genre?`<span class="genre-pill">${esc(b.genre)}</span>`:""}${tagsHtml}</div></div></div><div class="detail-grid"><section class="detail-section progress-section"><h3>Прогресс чтения</h3>${b.totalPages?`<div class="detail-progress-meta"><strong>${progress}%</strong><span>${Number(b.currentPage)||0} из ${Number(b.totalPages)} страниц</span></div><div class="detail-progress-track"><div style="width:${progress}%"></div></div>`:'<p class="detail-empty">Количество страниц пока не указано.</p>'}</section><section class="detail-section rating-section"><h3>Моя оценка</h3><div class="detail-rating">${b.rating?`★ ${esc(b.rating)} <small>/ 10</small>`:'<span class="detail-empty">Пока без оценки</span>'}</div></section>${detailed?section("Подробная оценка",`<div class="rating-detail-list">${detailed}</div>`):""}${collectionsHtml?section("Мои подборки",`<div class="detail-chip-list">${collectionsHtml}</div>`):""}<section class="detail-section dates-section"><h3>Даты чтения</h3><div class="date-pair"><div><span class="detail-label">Начало</span><strong>${fmtDate(b.startDate)}</strong></div><div><span class="detail-label">Завершение</span><strong>${fmtDate(b.finishDate)}</strong></div></div></section>${b.description?section("Описание книги",`<p class="detail-prose">${esc(b.description).replace(/\n/g,"<br>")}</p>`):""}${b.isbn||b.year?section("Данные издания",`<p class="detail-prose">${b.year?`Год: ${esc(b.year)}. `:""}${b.isbn?`ISBN: ${esc(b.isbn)}`:""}</p>`):""}${section("Заметки",b.notes?`<p class="detail-prose">${esc(b.notes).replace(/\n/g,"<br>")}</p>`:"")}${section("Отзыв и впечатления",b.review?`<p class="detail-prose">${esc(b.review).replace(/\n/g,"<br>")}</p>`:"")}${section("Любимые цитаты",b.quotes?`<p class="detail-prose quotes-prose">${esc(b.quotes).replace(/\n/g,"<br>")}</p>`:"")}</div>`;$("backToLibrary").onclick=showLibrary;$("editDetailBook").onclick=()=>editBook(id)}
function setSeriesFields(){const isSeries=$("bookType").value==="series";$("seriesFields").hidden=!isSeries;$("bookSeriesTitle").required=isSeries}
function resetForm(){ $("bookForm").reset();$("bookId").value="";["ratingPlot","ratingCharacters","ratingAtmosphere","ratingStyle","ratingEmotion"].forEach(id=>$(id).value="");$("bookTags").value="";$("bookCollections").value="";$("bookYear").value="";$("bookISBN").value="";$("bookDescription").value="";$("catalogQuery").value="";$("catalogResults").innerHTML="";$("catalogSearchStatus").textContent="";$("bookCurrent").value=0;$("bookType").value="standalone";$("seriesFields").hidden=true;$("bookSeriesTitle").required=false;$("dialogTitle").textContent="Новая книга";$("deleteBookBtn").hidden=true}
function openNew(){resetForm();$("bookDialog").showModal()}
function editBook(id){const b=books.find(x=>x.id===id);if(!b)return;resetForm();$("dialogTitle").textContent="Редактировать книгу";$("bookId").value=b.id;$("bookTitle").value=b.title||"";$("bookAuthor").value=b.author||"";$("bookYear").value=b.year||"";$("bookISBN").value=b.isbn||"";$("bookDescription").value=b.description||"";$("bookGenre").value=b.genre||"";$("bookTotal").value=b.totalPages||"";$("bookCurrent").value=b.currentPage||0;$("bookStatus").value=b.status||"want";$("bookRating").value=b.rating||"";$("ratingPlot").value=b.detailedRatings?.plot||"";$("ratingCharacters").value=b.detailedRatings?.characters||"";$("ratingAtmosphere").value=b.detailedRatings?.atmosphere||"";$("ratingStyle").value=b.detailedRatings?.style||"";$("ratingEmotion").value=b.detailedRatings?.emotion||"";$("bookTags").value=(b.tags||[]).join(", ");$("bookCollections").value=(b.collections||[]).join(", ");$("bookType").value=b.bookType||"standalone";$("bookSeriesTitle").value=b.seriesTitle||"";$("bookSeriesNumber").value=b.seriesNumber??"";$("bookStartDate").value=b.startDate||"";$("bookFinishDate").value=b.finishDate||"";$("bookCover").value=b.cover||"";$("bookNotes").value=b.notes||"";$("bookReview").value=b.review||"";$("bookQuotes").value=b.quotes||"";setSeriesFields();$("deleteBookBtn").hidden=false;$("bookDialog").showModal()}
function xmlText(node,localName){const el=[...node.getElementsByTagName("*")].find(x=>x.localName===localName);return el?.textContent?.trim()||""}
function xmlFirst(node,localName){return [...node.getElementsByTagName("*")].find(x=>x.localName===localName)||null}
function bytesToDataURL(bytes,mime){let binary="";const chunk=0x8000;for(let i=0;i<bytes.length;i+=chunk)binary+=String.fromCharCode(...bytes.subarray(i,i+chunk));return `data:${mime};base64,${btoa(binary)}`}
async function unzipEntries(buffer){
  const bytes=new Uint8Array(buffer),view=new DataView(buffer);let eocd=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--){if(view.getUint32(i,true)===0x06054b50){eocd=i;break}}
  if(eocd<0)throw new Error("Не удалось прочитать структуру EPUB (ZIP).");
  const count=view.getUint16(eocd+10,true);let offset=view.getUint32(eocd+16,true);const entries=new Map();
  for(let n=0;n<count;n++){
    if(view.getUint32(offset,true)!==0x02014b50)break;
    const method=view.getUint16(offset+10,true),compressed=view.getUint32(offset+20,true),nameLen=view.getUint16(offset+28,true),extraLen=view.getUint16(offset+30,true),commentLen=view.getUint16(offset+32,true),localOffset=view.getUint32(offset+42,true);
    const name=new TextDecoder().decode(bytes.slice(offset+46,offset+46+nameLen));
    const localName=view.getUint16(localOffset+26,true),localExtra=view.getUint16(localOffset+28,true),start=localOffset+30+localName+localExtra;
    entries.set(name,{method,data:bytes.slice(start,start+compressed)});offset+=46+nameLen+extraLen+commentLen;
  }
  return async name=>{const entry=entries.get(name);if(!entry)return null;if(entry.method===0)return entry.data;if(entry.method!==8)throw new Error("Этот тип сжатия EPUB не поддерживается браузером.");if(typeof DecompressionStream==="undefined")throw new Error("Встроенный браузер не поддерживает распаковку EPUB. Попробуй FB2 или PDF.");const stream=new Blob([entry.data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));return new Uint8Array(await new Response(stream).arrayBuffer())};
}
async function parseEpub(file){
  const get=await unzipEntries(await file.arrayBuffer());const containerBytes=await get("META-INF/container.xml");if(!containerBytes)throw new Error("В EPUB не найден файл container.xml.");
  const container=new DOMParser().parseFromString(new TextDecoder().decode(containerBytes),"application/xml");const root=xmlFirst(container,"rootfile");if(!root)throw new Error("Не найден основной файл EPUB.");
  const opfPath=root.getAttribute("full-path"),opfBytes=await get(opfPath);if(!opfBytes)throw new Error("Не удалось открыть метаданные EPUB.");
  const opf=new DOMParser().parseFromString(new TextDecoder().decode(opfBytes),"application/xml");const metadata=xmlFirst(opf,"metadata")||opf;const title=xmlText(metadata,"title");
  const creators=[...metadata.getElementsByTagName("*")].filter(x=>x.localName==="creator").map(x=>x.textContent.trim()).filter(Boolean);const author=creators.join(", ");
  const subject=xmlText(metadata,"subject");let seriesTitle="",seriesNumber="";
  const metas=[...metadata.getElementsByTagName("*")].filter(x=>x.localName==="meta");for(const m of metas){const name=(m.getAttribute("property")||m.getAttribute("name")||"").toLowerCase();if(name.includes("belongs-to-collection")||name.includes("calibre:series"))seriesTitle=m.textContent.trim();if(name.includes("group-position")||name.includes("calibre:series_index"))seriesNumber=m.textContent.trim()}
  const manifest=[...opf.getElementsByTagName("*")].filter(x=>x.localName==="item");let coverItem=manifest.find(x=>(x.getAttribute("properties")||"").split(/\s+/).includes("cover-image"));
  if(!coverItem){const coverMeta=metas.find(x=>(x.getAttribute("name")||"").toLowerCase()==="cover");if(coverMeta)coverItem=manifest.find(x=>x.getAttribute("id")===coverMeta.getAttribute("content"))}
  let cover="";if(coverItem){const href=coverItem.getAttribute("href"),base=opfPath.includes("/")?opfPath.slice(0,opfPath.lastIndexOf("/")+1):"";const full=(base+href).split("/").reduce((a,p)=>{if(p==="..")a.pop();else if(p!==".")a.push(p);return a},[]).join("/");const img=await get(full);if(img){const mime=coverItem.getAttribute("media-type")||({jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",gif:"image/gif",webp:"image/webp"}[full.split(".").pop().toLowerCase()]||"image/jpeg");cover=bytesToDataURL(img,mime)}}
  return {title,author,genre:subject,cover,bookType:seriesTitle?"series":"standalone",seriesTitle,seriesNumber};
}
function parseFb2(fileText){
  const doc=new DOMParser().parseFromString(fileText,"application/xml");if(doc.querySelector("parsererror"))throw new Error("Не удалось прочитать XML внутри FB2.");const info=xmlFirst(doc,"title-info")||doc;
  const title=xmlText(info,"book-title");const authors=[...info.getElementsByTagName("*")].filter(x=>x.localName==="author").map(a=>["first-name","middle-name","last-name"].map(k=>xmlText(a,k)).filter(Boolean).join(" ")).filter(Boolean);
  const genre=[...info.getElementsByTagName("*")].filter(x=>x.localName==="genre").map(x=>x.textContent.trim()).filter(Boolean).join(", ");const seq=[...info.getElementsByTagName("*")].find(x=>x.localName==="sequence");const seriesTitle=seq?.getAttribute("name")||"",seriesNumber=seq?.getAttribute("number")||"";
  let cover="";const coverpage=[...info.getElementsByTagName("*")].find(x=>x.localName==="coverpage");const img=coverpage&&[...coverpage.getElementsByTagName("*")].find(x=>x.localName==="image");const href=img?.getAttribute("href")||img?.getAttributeNS("http://www.w3.org/1999/xlink","href");if(href){const id=href.replace(/^#/ ,"");const binary=[...doc.getElementsByTagName("*")].find(x=>x.localName==="binary"&&x.getAttribute("id")===id);if(binary){const mime=binary.getAttribute("content-type")||"image/jpeg";cover=`data:${mime};base64,${binary.textContent.replace(/\s/g,"")}`}}
  return {title,author:authors.join(", "),genre,cover,bookType:seriesTitle?"series":"standalone",seriesTitle,seriesNumber};
}
function pdfString(source,key){const m=source.match(new RegExp("/"+key+"\\s*\\(([^)]*)\\)"));return m?m[1].replace(/\\([()\\])/g,"$1").replace(/\\n/g," ").trim():""}
function parsePdf(buffer){const bytes=new Uint8Array(buffer);let raw="";for(let i=0;i<bytes.length;i+=0x8000)raw+=String.fromCharCode(...bytes.subarray(i,i+0x8000));const title=pdfString(raw,"Title"),author=pdfString(raw,"Author");const pages=(raw.match(/\/Type\s*\/Page\b/g)||[]).length;return {title,author,totalPages:pages||0};}
$("bookFile").addEventListener("change",async e=>{
  const file=e.target.files?.[0];if(!file)return;const status=$("bookFileStatus");status.textContent="Читаю метаданные файла…";
  try{const ext=file.name.split(".").pop().toLowerCase();let data;if(ext==="epub")data=await parseEpub(file);else if(ext==="fb2"){const buffer=await file.arrayBuffer();const head=new TextDecoder("windows-1252").decode(buffer.slice(0,200));const enc=(head.match(/encoding=["\']([^"\']+)/i)||[])[1]||"utf-8";data=parseFb2(new TextDecoder(enc).decode(buffer));}else if(ext==="pdf")data=parsePdf(await file.arrayBuffer());else throw new Error("Выбери файл EPUB, FB2 или PDF.");
    if(data.title)$("bookTitle").value=data.title;if(data.author)$("bookAuthor").value=data.author;if(data.genre)$("bookGenre").value=data.genre;if(data.cover)$("bookCover").value=data.cover;if(data.totalPages)$("bookTotal").value=data.totalPages;
    if(data.bookType==="series"){$("bookType").value="series";$("bookSeriesTitle").value=data.seriesTitle||"";$("bookSeriesNumber").value=data.seriesNumber||"";setSeriesFields()}
    const got=[data.title?"название":"",data.author?"автора":"",data.cover?"обложку":"",data.bookType==="series"?"серию":"",data.totalPages?"число страниц":""].filter(Boolean);
    status.textContent=got.length?`Добавлено: ${got.join(", ")}. Проверь данные и при необходимости дополни их вручную.`:"Файл прочитан, но метаданные не найдены. Заполни карточку вручную.";
  }catch(err){status.textContent="Не удалось извлечь данные: "+err.message;alert(status.textContent)}finally{e.target.value=""}
});


let catalogResultsData=[];
async function searchCatalog(){
  const query=$("catalogQuery").value.trim(),status=$("catalogSearchStatus"),results=$("catalogResults");
  if(!query){status.textContent="Введи название книги или автора.";return}
  status.textContent="Ищу в Open Library…";results.innerHTML="";
  try{
    const params=new URLSearchParams({q:query,limit:"12",fields:"key,title,author_name,first_publish_year,number_of_pages_median,cover_i,isbn,subject,edition_count"});
    const response=await fetch("https://openlibrary.org/search.json?"+params.toString(),{headers:{Accept:"application/json"}});
    if(!response.ok)throw new Error("Каталог временно недоступен.");
    const data=await response.json();catalogResultsData=(data.docs||[]);
    if(!catalogResultsData.length){status.textContent="Ничего не найдено. Попробуй другое написание или заполни карточку вручную.";return}
    status.textContent=`Найдено результатов: ${data.numFound||catalogResultsData.length}. Выбери нужную книгу:`;
    results.innerHTML=catalogResultsData.map((book,i)=>{
      const author=(book.author_name||[]).slice(0,2).join(", ");
      const cover=book.cover_i?`<img src="https://covers.openlibrary.org/b/id/${Number(book.cover_i)}-S.jpg" alt="" loading="lazy">`:'<span class="catalog-cover-placeholder">Ч</span>';
      const meta=[book.first_publish_year,book.number_of_pages_median?`${book.number_of_pages_median} стр.`:"",book.edition_count?`${book.edition_count} изд.`:""].filter(Boolean).join(" · ");
      return `<button type="button" class="catalog-result" data-catalog-index="${i}">${cover}<span class="catalog-result-info"><strong>${esc(book.title||"Без названия")}</strong><span>${esc(author||"Автор не указан")}</span><small>${esc(meta)}</small></span><span class="catalog-choose">Выбрать</span></button>`;
    }).join("");
  }catch(error){status.textContent=error.message.includes("Failed to fetch")?"Не удалось подключиться к каталогу. Проверь интернет и попробуй ещё раз.":error.message}
}
async function applyCatalogBook(index){
  const b=catalogResultsData[index];if(!b)return;
  $("bookTitle").value=b.title||"";$("bookAuthor").value=(b.author_name||[]).slice(0,3).join(", ");
  $("bookYear").value=b.first_publish_year||"";$("bookTotal").value=b.number_of_pages_median||"";
  $("bookISBN").value=(b.isbn||[])[0]||"";
  $("bookGenre").value=(b.subject||[]).slice(0,3).join(", ");
  if(b.cover_i)$("bookCover").value=`https://covers.openlibrary.org/b/id/${Number(b.cover_i)}-L.jpg`;
  $("catalogSearchStatus").textContent="Основные сведения добавлены. Загружаю описание, если оно есть…";
  $("catalogResults").innerHTML="";
  if(b.key){
    try{
      const response=await fetch(`https://openlibrary.org${b.key}.json`,{headers:{Accept:"application/json"}});
      if(response.ok){const work=await response.json();const description=typeof work.description==="string"?work.description:work.description?.value;if(description)$("bookDescription").value=description}
    }catch(_){}
  }
  $("catalogSearchStatus").textContent="Готово! Проверь сведения: данные каталога могут относиться к другому изданию. Всё можно исправить вручную.";
}
$("catalogSearchBtn").addEventListener("click",searchCatalog);
$("catalogQuery").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();searchCatalog()}});
$("catalogResults").addEventListener("click",e=>{const button=e.target.closest("[data-catalog-index]");if(button)applyCatalogBook(Number(button.dataset.catalogIndex))});
$("addBookBtn").onclick=openNew;$("emptyAddBtn").onclick=openNew;$("closeDialog").onclick=()=>$("bookDialog").close();$("cancelDialog").onclick=()=>$("bookDialog").close();$("bookType").addEventListener("change",setSeriesFields);
$("bookForm").addEventListener("submit",async e=>{e.preventDefault();const id=$("bookId").value||crypto.randomUUID();const old=books.find(b=>b.id===id);const total=Number($("bookTotal").value)||0;const current=Math.max(0,Math.min(Number($("bookCurrent").value)||0,total||100000));const status=$("bookStatus").value;let startDate=$("bookStartDate").value||old?.startDate||"";let finishDate=$("bookFinishDate").value||old?.finishDate||"";if(status==="reading"&&!startDate)startDate=todayISO();if(status==="finished"&&!finishDate)finishDate=todayISO();const bookType=$("bookType").value;const b={id,title:$("bookTitle").value.trim(),author:$("bookAuthor").value.trim(),genre:$("bookGenre").value.trim(),totalPages:total,currentPage:current,status,rating:Number($("bookRating").value)||null,detailedRatings:{plot:Number($("ratingPlot").value)||null,characters:Number($("ratingCharacters").value)||null,atmosphere:Number($("ratingAtmosphere").value)||null,style:Number($("ratingStyle").value)||null,emotion:Number($("ratingEmotion").value)||null},tags:splitList($("bookTags").value),collections:splitList($("bookCollections").value),bookType,seriesTitle:bookType==="series"?$("bookSeriesTitle").value.trim():"",seriesNumber:bookType==="series"?$("bookSeriesNumber").value:"",startDate,finishDate,cover:$("bookCover").value.trim(),year:$("bookYear").value.trim(),isbn:$("bookISBN").value.trim(),description:$("bookDescription").value.trim(),notes:$("bookNotes").value.trim(),review:$("bookReview").value.trim(),quotes:$("bookQuotes").value.trim(),createdAt:old?.createdAt||Date.now(),updatedAt:Date.now(),readingHistory:Array.isArray(old?.readingHistory)?old.readingHistory:[]};addProgressHistory(old,b);if(total&&current>=total&&status==="reading")b.status="finished";if(b.status==="finished"&&!b.finishDate)b.finishDate=todayISO();await putBook(b);$("bookDialog").close();await refresh();if(activeBookId===id)renderBookDetail(id)});
$("deleteBookBtn").onclick=async()=>{const id=$("bookId").value;if(id&&confirm("Удалить эту книгу из библиотеки?")){await removeBook(id);$("bookDialog").close();activeBookId=null;await refresh();showLibrary()}};
async function refresh(){books=await allBooks();render()}
$("searchInput").addEventListener("input",render);$("statusFilter").addEventListener("change",render);$("sortSelect").addEventListener("change",render);$("tagFilter").addEventListener("change",render);$("collectionFilter").addEventListener("change",render);
$("saveGoalBtn").onclick=()=>{const v=Math.max(1,Math.min(500,Number($("goalInput").value)||30));localStorage.setItem("readingGoal",v);updateStats()};
$("exportBtn").onclick=()=>{const payload={app:"Читательский дневник",version:6,exportedAt:new Date().toISOString(),books,goal:Number(localStorage.getItem("readingGoal")||30)};const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="moy-chitatelskiy-dnevnik.json";a.click();URL.revokeObjectURL(url)};
$("importInput").addEventListener("change",async e=>{const file=e.target.files[0];if(!file)return;try{const data=JSON.parse(await file.text());if(!Array.isArray(data.books))throw new Error("В файле не найден список книг");if(!confirm(`Импортировать ${data.books.length} книг? Совпадающие ID будут обновлены.`))return;for(const b of data.books){if(b&&b.id&&b.title)await putBook({bookType:"standalone",seriesTitle:"",seriesNumber:"",startDate:"",finishDate:"",notes:"",...b,updatedAt:Date.now()})}if(data.goal)localStorage.setItem("readingGoal",data.goal);await refresh();alert("Импорт завершён.")}catch(err){alert("Не удалось импортировать файл: "+err.message)}finally{e.target.value=""}});
$("calendarPrev").addEventListener("click",()=>{calendarMonth=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()-1,1);selectedReadingDate=dateISO(calendarMonth);renderCalendar()});$("calendarNext").addEventListener("click",()=>{calendarMonth=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+1,1);selectedReadingDate=dateISO(calendarMonth);renderCalendar()});
const einkToggle=$("einkToggle");function setEinkMode(enabled){document.body.classList.toggle("eink",enabled);einkToggle.setAttribute("aria-pressed",String(enabled));localStorage.setItem("einkMode",enabled?"1":"0")}
einkToggle.addEventListener("click",()=>setEinkMode(!document.body.classList.contains("eink")));
const savedEink=localStorage.getItem("einkMode");if(savedEink!==null)setEinkMode(savedEink==="1");else if(window.matchMedia("(monochrome)").matches||window.matchMedia("(prefers-contrast: more)").matches)setEinkMode(true);
if("serviceWorker"in navigator&&location.protocol!=="file:"){window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}))}
(async()=>{try{db=await openDB();await refresh();if(window.matchMedia("(monochrome)").matches||window.matchMedia("(prefers-contrast: more)").matches)document.body.classList.add("eink")}catch(e){console.error(e);alert("Не удалось открыть локальную базу данных. Попробуй другой браузер.")}})();
