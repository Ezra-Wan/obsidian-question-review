const {Plugin,Component,Menu,Modal,Notice,MarkdownRenderChild,getLanguage,Platform,setIcon,PluginSettingTab,editorInfoField,editorLivePreviewField}=require("obsidian")
const colors=["var(--xr-first)","var(--xr-second)","var(--xr-third)"]
const defaults={autoGroup:1,omitSections:"",omitFiles:"",first:"主组",second:"第二组"}
const splitList=s=>String(s||"").split(/[,，\n]/).map(x=>x.trim()).filter(Boolean)
const tidy=s=>String(s||"").replace(/<!--[\s\S]*?-->|<\/?[^>\n]+>/g,"")
 .replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g,(_,a,b)=>b||a)
 .replace(/\[([^\]]+)\]\([^)]+\)/g,"$1").replace(/\*\*|__|==|~~|`/g,"")
 .replace(/\s+/g," ").trim()
// Keep previously stored marks tied to the rules that created them.
const legacyMatching={levels:[3],prefixes:["Q："]}
const defaultPrefixes=["Q：","Q:"]
// Keep literal markers independent of regular-expression syntax and of UI order.
function matchingRules(options={}){
 const source=options?.matching??options??{}
 const levels=Array.isArray(source.levels)?source.levels:[3]
 const prefixes=Array.isArray(source.prefixes)?source.prefixes:defaultPrefixes
 return {
  levels:[...new Set(levels.filter(n=>Number.isInteger(n)&&n>=1&&n<=6))].sort((a,b)=>a-b),
  prefixes:[...new Set(prefixes.filter(p=>typeof p==="string"&&!/[\r\n]/.test(p)).map(p=>p.trim()).filter(Boolean))]
 }
}
function marker(title,prefixes){
 let best=""
 for(const p of prefixes)if(p.length>best.length&&title.startsWith(p))best=p
 return best&&title.slice(best.length).trim()?best:""
}
const cleanPrefix=s=>String(s||"").replace(/<\/?mark\b[^>]*>|==/gi,"").trim()
const canon=(s,prefix="Q：")=>{
 const title=tidy(s)
 const text=prefix&&title.startsWith(prefix)?title.slice(prefix.length).trim():title
 return text.replace(/^\d+、\s*/,"").replace(/\s*[（(]P\s*[\d\s、，,–—~.-]+[）)]\s*$/i,"").trim()||title
}
// One in-memory revision per document, exclusively to reject obsolete UI actions.
// Identity and persistent data never depend on the answer or a line number.
const revision=text=>text.includes("\r")?text.replace(/\r\n/g,"\n"):text
function headers(text,cache,options){
 const {prefixes}=matchingRules(options)
 const out=parseHeaders(text,cache,prefixes)
 out.rev=revision(text)
 out.prefixes=JSON.stringify(prefixes)
 // Retain only Markdown structure, so changed rules can rescan cached notes immediately.
 if(cache?.sections)out.structure={headings:cache.headings,sections:cache.sections.filter(b=>b.type==="paragraph")}
 return out
}
function rematch(list,options){
 if(list.rev==null||list.prefixes===JSON.stringify(matchingRules(options).prefixes))return list
 const next=headers(list.rev,list.structure,options)
 next.pending=list.pending
 return next
}
function parseHeaders(text,cache,prefixes){
 // Obsidian supplies the heading tree and paragraph boundaries. The standalone preview uses the fallback.
 if(cache?.sections){
  const out=[...(cache.headings||[])]
  if(prefixes.length){
   const lines=text.split(/\r?\n/)
   for(const block of cache.sections){
    if(block.type!=="paragraph")continue
    for(let i=block.position.start.line;i<=block.position.end.line;i++){
     const title=lines[i]?.trim()
     if(marker(cleanPrefix(title),prefixes))out.push({heading:title,level:0,position:{start:{line:i}}})
    }
   }
  }
  return out.sort((a,b)=>a.position.start.line-b.position.start.line)
 }
 const result=[];let fence="",yaml=false
 for(const [i,s] of text.split(/\r?\n/).entries()){
  if(!i&&/^\uFEFF?---\s*$/.test(s)){yaml=true;continue}
  if(yaml){if(/^(?:---|\.\.\.)\s*$/.test(s))yaml=false;continue}
  if(fence){if(s.trim().startsWith(fence)&&new Set(s.trim()).size===1)fence="";continue}
  const code=s.match(/^ {0,3}(`{3,}|~{3,})/)
  if(code){fence=code[1];continue}
  const m=s.match(/^ {0,3}(#{1,6})[ \t]+(.+?)\s*$/)
  if(m)result.push({heading:m[2].replace(/\s+#+$/,""),level:m[1].length,position:{start:{line:i}}})
  else if(!/^ {4}|^\t/.test(s)&&marker(cleanPrefix(s),prefixes))result.push({heading:s.trim(),level:0,position:{start:{line:i}}})
 }
 return result
}
// Earlier versions used [path, title, ordinal] or [path, "q", scope, title].
// Neither identifies the question format. Import only against the original rules.
// Modern, legacy ordinal and wrapped conflict keys all carry the source path.
function mapRecordPath(key,remap){
 if(typeof key!=="string")return key
 try{
  const wrapped=key.startsWith("~")
  const tuple=JSON.parse(wrapped?key.slice(1):key)
  if(!Array.isArray(tuple)||typeof tuple[0]!=="string")return key
  const path=wrapped&&tuple.length===2?mapRecordPath(tuple[0],remap):remap(tuple[0])
  if(path===tuple[0])return key
  if(path===null)return null
  tuple[0]=path
  return (wrapped?"~":"")+JSON.stringify(tuple)
 }catch{return key}
}
function legacyByFile(s){
 const lookup=new Map()
 for(const field of ["marks","skip","sections"]){
  for(const key of Object.keys(s[field]||{})){
   if(!key.startsWith("[")||!/(?:[0-9]|")\]$/.test(key))continue
   let tuple
   try{tuple=JSON.parse(key)}catch{continue}
   if(!Array.isArray(tuple)||typeof tuple[0]!=="string")continue
   const ordinal=tuple.length===3&&Number.isInteger(tuple[2])
   const scoped=tuple.length===4&&tuple[1]==="q"&&field!=="sections"
   if(!ordinal&&!scoped)continue
   const [path,id]=tuple
   if(!lookup.has(path))lookup.set(path,new Map())
   const map=lookup.get(path),name=scoped?"v32:"+key:(field==="sections"?"s:":"q:")+id
   if(!map.has(name))map.set(name,[])
   map.get(name).push({key,field,n:ordinal?tuple[2]:1})
  }
 }
 return lookup
}
function analyse(file,list,s,old=legacyByFile(s)){
 const {path}=file,options=s.options
 const rules=matchingRules(options)
 // Migrate even currently disabled formats. Never infer an old format from a
 // question added later, or let the current preferences affect that decision.
 if(!list.pending&&old.has(path)&&options.matching!==legacyMatching){
  const prior={...s,options:{...options,matching:legacyMatching}}
  const imported=analyse(file,list,prior,old)
  if(prior.unmatched)s.unmatched=prior.unmatched
  const current=analyse(file,list,s,new Map())
  current.dirty||=imported.dirty
  return current
 }
 list=rematch(list,options)
 const parts=path.split("/"),fileName=parts.pop()
 let override=s.groups[path]
 while(override==null){
  const parent=parts.join("/")+"/"
  override=s.folders[parent]
  if(!parts.length)break
  parts.pop()
 }
 const blocked=splitList(options.omitFiles).some(x=>fileName.toLowerCase().includes(x.toLowerCase()))
 if(blocked)override=0
 const members=groupIds(override??options.autoGroup)
 const excluded=new Set(splitList(options.omitSections).map(tidy))
 const entries=[],parents=[],qs=[],manual=groupIds(override).length>0
 const byKey=new Map(),byName=new Map(),scopes=new Map(),bindings=new Map(),aliases=new Map()
 const append=(map,key,row)=>{
  if(!map.has(key))map.set(key,[])
  map.get(key).push(row)
 }
 let section=null,dirty=false
 for(const h of list){
  const title=tidy(h.heading),level=h.level
  if(!title)continue
  if(level)while(parents.length&&parents.at(-1).level>=level)parents.pop()
  const row={title,level,line:h.position.start.line,path,rev:list.rev}
  const ancestry=parents.map(p=>[p.level,p.title])
  if(level===1)section=null
  if(level===2){
   section=row
   row.sectionKey=JSON.stringify([path,"s",ancestry,title])
   append(scopes,row.sectionKey,row)
   append(byName,"s:"+title,row)
  }
  row.sectionKey=section?.sectionKey??null
  row.sectionLine=section?.line
  // Preserve the distinction between a source marker and inline code
  // before removing Markdown punctuation to build a canonical title.
  const prefix=cleanPrefix(h.heading).startsWith("`")?"":marker(title,rules.prefixes)
  if(rules.levels.includes(level)||prefix){
   // Bare lines and the question heading above them are peers, not parent and child.
   const last=parents.at(-1)
   const scope=!level&&(last?.level===3||last?.question&&last.level>=4)?ancestry.slice(0,-1):ancestry
   const storageScope=!level&&last?.level===3?ancestry.slice(0,-1):ancestry
   const id=canon(title,prefix)
   const group=JSON.stringify([path,"q",scope,id])
   // Separate persisted identities from the normalized titles used for conflicts.
   row.base=JSON.stringify([path,"q",storageScope,level?canon(title,""):id,level||prefix])
   if(old.has(path))append(byName,"v32:"+JSON.stringify([path,"q",storageScope,canon(title)]),row)
   if(level===3)append(aliases,JSON.stringify([path,"q",scope,canon(title)]),row)
   append(bindings,row.base,row)
   append(byKey,group,row)
   append(byName,"q:"+id,row)
  }
  if(level)parents.push({level,title:level===3?canon(title):title,question:!!row.base})
  entries.push(row)
 }
 function clear(field,key){
  if(!list.pending&&Object.hasOwn(s[field]||{},key)){delete s[field][key];dirty=true}
 }
 if(!list.pending)for(const [name,records] of old.get(path)||[]){
  const candidates=byName.get(name)||[]
  const safe=candidates.length===1&&records.every(r=>r.n===1)
  for(const {key,field} of records){
   const dst=field==="sections"?candidates[0]?.sectionKey:candidates[0]?.base
   if(safe&&!Object.hasOwn(s[field],dst)){
    s[field][dst]=s[field][key]
    if(field==="sections")(s.legacySections??={})[dst]=true
   }else if(!safe)(s.unmatched??=[]).push([field,key,s[field][key]])
   clear(field,key)
  }
 }
 // Validate before applying any visibility, mode, grouping or skip rules.
 const conflicts=new Set()
 // Also reject aliases that reduce to the same persisted key under different prefix settings.
 for(const groups of [byKey,bindings,aliases])for(const [key,twins] of groups){
  if(twins.length<2)continue
  conflicts.add(JSON.stringify(JSON.parse(key)[2]))
  for(const row of twins){clear("marks",row.base);clear("skip",row.base)}
  for(let i=0;i<twins.length;i++){
   twins[i].conflict=true
   twins[i].peer=twins[(i+1)%twins.length].line
  }
 }
 // If B was renamed to A and then back to B, B's old binding must not revive.
 // Only consider stale keys in an affected scope. Never touch a distinct live title.
 if(!list.pending&&conflicts.size){
  const prefix="["+JSON.stringify(path)+',"q",'
  // A longer prefix can hide an existing binding without any edit to the note.
  // Keep the old format dormant, without giving its checks to the new format.
  const shadowed=new Set()
  for(const row of entries){
   if(row.level||!row.base||row.conflict)continue
   const [,,parent,,selected]=JSON.parse(row.base)
   for(const token of rules.prefixes){
    if(token===selected||!selected.startsWith(token))continue
    shadowed.add(JSON.stringify([path,"q",parent,canon(row.title,token),token]))
   }
  }
  for(const field of ["marks","skip"])for(const key of Object.keys(s[field]||{})){
   if(bindings.has(key)||shadowed.has(key)||!key.startsWith(prefix))continue
   let scope,format
   try{
    const parts=JSON.parse(key)
    scope=JSON.stringify(parts[2]);format=parts[4]??3
   }catch{continue}
   // Inactive formats are dormant, not deleted. They can be turned back on.
   if(typeof format==="number"?!rules.levels.includes(format):!rules.prefixes.includes(format))continue
   if(conflicts.has(scope))clear(field,key)
  }
 }
 for(const [key,repeated] of scopes)if(repeated.length>1){
  // Two indistinguishable parent sections must never acquire each other's exemptions.
  clear("sections",key);clear("legacySections",key)
  for(const row of repeated)row.ambiguousSection=true
 }
 let omit=0
 const documentMode=s.documents?.[path]
 for(const row of entries){
  const {level,title}=row
  if(level){
   if(omit&&level<=omit)omit=0
   const include=documentMode===false||(level===2&&s.sections?.[row.sectionKey]===false)
   if(!omit&&excluded.has(title)&&!include)omit=level
  }
  row.excluded=!!omit
  if(!omit&&row.base){
   row.key=row.conflict?"~"+JSON.stringify([row.base,row.line]):row.base
   qs.push(row)
  }
 }
 return {id:path,path,entries,qs,def:members[0]||0,manual,members,blocked,rev:list.rev,dirty}
}
// Isolate a Q line even when a soft line break shares its paragraph with the answer.
function wrapPrompts(root,sources,prefixes,note){
 const promptLines=new Set(note.qs.filter(q=>!q.level).map(q=>q.line))
 for(const p of root.querySelectorAll(".markdown-preview-view p")){
  if(p.closest(".internal-embed,.markdown-embed,blockquote,.callout,li,.xr-demo-guide")||p.querySelector(".xr-qline")||!prefixes.some(token=>p.textContent.includes(token)))continue
  const source=sources.get(p)
  const rows=[[]]
  let afterBreak=false
  for(const node of Array.from(p.childNodes)){
   if(node.nodeName==="BR"){rows.push([]);afterBreak=true;continue}
   if(node.nodeType!==3){afterBreak=false;rows.at(-1).push(node);continue}
   if(!node.data)continue
   // Obsidian renders a soft break as <br> followed by a literal newline.
   // Count that pair once and leave both nodes in place across rule changes.
   let part=node
   while(part){
    const at=part.data.indexOf("\n")
    if(at<0){rows.at(-1).push(part);afterBreak=false;break}
    const br=at?part.splitText(at):part
    if(at)rows.at(-1).push(part)
    if(at||!afterBreak)rows.push([])
    afterBreak=false
    part=br.data.length>1?br.splitText(1):null
   }
  }
  for(const [offset,row] of rows.entries()){
   if(!row.length||!marker(row.map(node=>node.textContent).join("").trimStart(),prefixes))continue
   // Markdown renders Q\: and an inline code span as visible Q: text.
   // Only decorate lines that the source parser accepted.
   if(source&&source.rev===note.rev&&!promptLines.has(source.line+offset))continue
   const first=row.find(node=>node.textContent.trim())
   if(first?.nodeName==="CODE")continue
   const span=p.ownerDocument.createElement("span")
   span.className="xr-qline"
   if(source)sources.set(span,{...source,line:source.line+offset,offset})
   p.insertBefore(span,row[0]);span.append(...row)
  }
 }
}
function addEditor(plugin){
 if(!plugin.registerEditorExtension||!editorInfoField||!editorLivePreviewField)return
 const {ViewPlugin,Decoration,WidgetType}=require("@codemirror/view")
 const {StateEffect}=require("@codemirror/state")
 const update=StateEffect.define()
 class Boxes extends WidgetType{
  constructor(q){super();this.q=q;this.k=plugin.mark(q);this.off=plugin.skipped(q);this.mode=plugin.overall(q);this.look=plugin.s.options.appearance;this.lang=plugin.guideLang}
  eq(b){return this.lang===b.lang&&this.look===b.look&&this.mode===b.mode&&this.q.rev===b.q.rev&&this.q.key===b.q.key&&this.k===b.k&&this.off===b.off}
  toDOM(view){
   const box=view.dom.ownerDocument.createElement("span");box.className="xr-inline"
   plugin.controls(box,this.q,view);return box
  }
  ignoreEvent(){return true}
 }
 class Count extends WidgetType{
  constructor(text){super();this.text=text}
  eq(other){return this.text===other.text}
  toDOM(view){
   const span=view.dom.ownerDocument.createElement("span")
   span.className="xr-section-count";span.textContent=this.text
   return span
  }
  ignoreEvent(){return true}
 }
 const editors=new Set()
 plugin.redraw=()=>{for(const view of editors)if(view.dom.isConnected)view.dispatch({effects:update.of(true)})}
 function decorations(view){
  const state=view.state,file=state.field(editorInfoField,false)?.file
  if(!file||!state.field(editorLivePreviewField,false))return Decoration.none
  const c=plugin.idx.get(file.path)
  if(!c?.qs.length||revision(state.doc.toString())!==c.rev)return Decoration.none
  const values=[]
  for(const q of c.qs){
   if(q.line>=state.doc.lines)continue
   const line=state.doc.line(q.line+1)
   if(tidy(q.level?line.text.replace(/^\s*#{1,6}\s+/,"").replace(/\s+#+$/,""):line.text)!==q.title)continue
   const active=c.def>0,dim=active&&(plugin.mark(q)||plugin.skipped(q))
   values.push(Decoration.line({class:"xr-question"+(q.level?"":" xr-plain")+(dim?" xr-dim":"")}).range(line.from))
   if(active)values.push(Decoration.widget({widget:new Boxes(q),side:1}).range(line.to))
  }
  if(c.def&&view.dom.classList.contains("cm-editor")){
   for(const h of c.entries)if(h.level===2&&h.line<state.doc.lines){
    const text=plugin.countSection(c,h)
    if(text)values.push(Decoration.widget({widget:new Count(text),side:1}).range(state.doc.line(h.line+1).to))
   }
  }
  return Decoration.set(values,true)
 }
 plugin.registerEditorExtension(ViewPlugin.fromClass(class{
  constructor(view){this.view=view;editors.add(view);this.d=decorations(view)}
  update(v){
   if(v.docChanged||v.viewportChanged||v.transactions.some(t=>t.effects.some(e=>e.is(update)))||
     v.state.field(editorLivePreviewField,false)!==v.startState.field(editorLivePreviewField,false)||
     v.state.field(editorInfoField,false)?.file!==v.startState.field(editorInfoField,false)?.file)this.d=decorations(v.view)
  }
  destroy(){editors.delete(this.view)}
 },{decorations:v=>v.d}))
}


function el(parent,cls,text,tag="div"){
 const e=parent.ownerDocument.createElement(tag);e.className=cls
 if(text!=null)e.textContent=text
 parent.appendChild(e);return e
}
function btn(p,t,title,fn){
 const b=el(p,"xr-btn",t,"button");b.title=title;b.setAttribute("aria-label",title)
 b.onmousedown=e=>{e.stopPropagation();e.preventDefault()}
 b.onclick=e=>{e.stopPropagation();e.preventDefault();fn()};return b
}
// A note can be in more than one group. The previous single numeric assignment
// still works. Membership does not affect the identity or progress of a card.
const groupIds=v=>Array.isArray(v)?[...new Set(v.filter(id=>Number.isInteger(id)&&id>0))]:Number.isInteger(v)&&v>0?[v]:[]
const compact=ids=>ids.length>1?ids:ids[0]||0
const localText=plugin=>(zh,en)=>plugin.guideLang==="en"?en:zh
function indexPendingMessage(plugin){
 return localText(plugin)("还有笔记未完成索引。修改已保留，请稍后重试。","Some notes are still being indexed. Your changes are intact. Please try again shortly.")
}
function setupGroups(state){
 if(!Array.isArray(state.decks)){
  const assigned=new Set([state.options.autoGroup,...Object.values(state.groups),...Object.values(state.folders)].flatMap(groupIds))
  state.decks=[{id:1,name:state.options.first||"主组"}]
  if(assigned.has(2)||state.options.second!=="第二组")state.decks.push({id:2,name:state.options.second||"第二组"})
 }
 state.nextDeck=Math.max(state.nextDeck||1,1,...state.decks.map(d=>d.id+1))
}
function labelOf(path){return path.split("/").pop().replace(/\.md$/i,"")}
function keyboardButton(p,css,title,click){
 const b=el(p,css,title,"button");b.type="button"
 b.onclick=e=>{e.preventDefault();e.stopPropagation();click(e)}
 return b
}
function getField(p,title,placeholder){
 const field=el(p,"xr-field",null,"input")
 field.type="text";field.placeholder=placeholder;field.autocomplete="off";field.setAttribute("aria-label",title)
 return field
}
class GroupDialog extends (Modal||class{}){
 constructor(plugin,mode,group,seed){
  super(plugin.app);this.p=plugin;this.mode=mode;this.group=group;this.seed=seed
 }
 onOpen(){
  this.modalEl.lang=this.p.guideLang
  this.modalEl.classList.add("xr-modal")
  this.contentEl.classList.add("xr-dialog")
  if(this.mode==="pick")this.pick()
  else this.edit()
 }
 onClose(){
  if(this.p.dialog===this)this.p.dialog=null
  this.contentEl.replaceChildren()
 }
 pick(){
  const p=this.p,root=this.contentEl,c=this.seed,t=localText(p)
  this.modalEl.classList.add("xr-quick")
  this.setTitle(c?t("当前章节的背诵组","Groups for this note"):t("背诵组","Review groups"))
  if(c)el(root,"xr-file-caption",labelOf(c.path))
  const section=el(root,"xr-picker")
  const bind=(key,fn)=>this.scope.register([],key,e=>{
   if(!e.repeat&&!e.isComposing)fn()
   return false
  })
  const jump=()=>{this.close();p.editGroup(null,c)}
  p.s.decks.forEach((deck,i)=>{
   const pick=()=>{this.close();if(c)p.toggleFile(c.path,deck.id);else p.editGroup(deck)}
   const row=keyboardButton(section,"xr-pick-row","",pick)
   const has=c?.members.includes(deck.id)
   el(row,"xr-key",i<9?String(i+1):"","kbd")
   el(row,"xr-name",deck.name,"span")
   el(row,"xr-pick-action",c?(has?t("✓ 已加入","✓ Added"):t("＋ 加入","＋ Add")):t("管理","Manage"),"span")
   row.classList.toggle("is-member",!!has)
   row.title=c?(has?t("从此组移出当前章","Remove this note from the group"):t("将当前章加入此组","Add this note to the group")):t("管理此组","Manage this group")
   row.setAttribute("aria-label",deck.name+" "+row.title)
   if(i<9)bind(String(i+1),pick)
  })
  const create=keyboardButton(root,"xr-pick-row xr-new-row","",jump)
  el(create,"xr-key","C","kbd");el(create,"xr-name",t("新建背诵组","New review group"),"span")
  bind("c",jump)
  const rows=[...root.querySelectorAll("button.xr-pick-row")]
  for(const [key,d] of [["ArrowDown",1],["ArrowUp",-1]])bind(key,()=>{
   const i=rows.indexOf(root.ownerDocument.activeElement)
   rows[(i+d+rows.length)%rows.length].focus()
  })
  rows[0]?.focus({preventScroll:true})
 }
 addDeletion(deck,actions,footer){
  const p=this.p,root=this.contentEl,t=localText(p)
  const confirm=el(root,"xr-actions xr-confirm");confirm.hidden=true
  el(confirm,"xr-confirm-name",t("删除背诵组「"+deck.name+"」？","Delete the group “"+deck.name+"”?"))
  const option=el(confirm,"xr-delete-option",null,"label")
  const clear=el(option,"xr-clear-progress",null,"input");clear.type="checkbox"
  const label=el(option,"",null,"span")
  el(confirm,"xr-tally",t("笔记原文和免背设置都会保留。若笔记还在其他组中，它的打卡记录也会保留。",
   "Your notes and exclusions will be kept. Notes that also belong to another group will keep their review history."))
  const error=el(confirm,"xr-validation");error.setAttribute("role","alert");error.hidden=true
  const buttons=el(confirm,"xr-action-buttons")
  let version
  const update=()=>{
   submit.textContent=clear.checked?t("删除组并清除记录","Delete group and progress"):t("仅删除组","Delete group only")
  }
  const reset=()=>{
   version=p.version
   const {keys,unmatched}=p.groupProgress(deck.id)
   const count=keys.length+unmatched.size
   clear.disabled=!count
   clear.checked=false
   label.textContent=count?t("同时永久清除本组独有的 "+count+" 条打卡记录",
    "Permanently delete "+count+(count===1?" review record":" review records")+" unique to this group"):
    t("没有本组独有的打卡记录可清除。","This group has no progress records of its own.")
   update()
  }
  const show=visible=>{
   root.classList.toggle("xr-deleting",visible)
   confirm.hidden=!visible
   footer.hidden=visible
   error.hidden=true
  }
  const remove=keyboardButton(actions,"xr-remove",t("删除组","Delete group"),()=>{
   reset();show(true);back.focus()
  })
  const back=keyboardButton(buttons,"xr-cancel",t("取消","Cancel"),()=>{show(false);remove.focus()})
  const submit=keyboardButton(buttons,"mod-warning","",async()=>{
   if(submit.disabled||confirm.hidden)return
   submit.disabled=back.disabled=clear.disabled=true
   error.hidden=true
   try{
    await p.deleteGroup(deck.id,clear.checked,version)
    if(p.dialog===this)this.close()
   }catch{
    if(p.dialog!==this)return
    error.textContent=p.version===version?t("删除未保存，请重试。","Could not save the deletion. Please try again."):
     t("分组或进度已变化，请重新确认。","The group or progress changed. Please review your choice again.")
    error.hidden=false
    reset()
    submit.disabled=back.disabled=false
    back.focus()
   }
  })
  clear.onchange=update
 }
 edit(){
  const p=this.p,root=this.contentEl,deck=this.group,t=localText(p)
  this.setTitle(deck?t("管理背诵组","Manage review group"):t("新建背诵组","New review group"))
  const notes=p.items.filter(c=>!c.blocked).sort((a,b)=>a.path.localeCompare(b.path,p.guideLang,{numeric:true}))
  const field=getField(root,t("背诵组名称","Group name"),t("组名，例如 自然科学","Group name, e.g. Biology"))
  field.classList.add("xr-group-name");field.value=deck?.name||""
  const error=el(root,"xr-validation");error.setAttribute("role","alert");error.hidden=true
  const countNames=new Map()
  for(const c of notes)countNames.set(labelOf(c.path),(countNames.get(labelOf(c.path))||0)+1)
  const selected=new Set(deck?notes.filter(c=>c.members.includes(deck.id)).map(c=>c.path):this.seed?[this.seed.path]:[])
  const stats=new Map(notes.map(c=>[c.path,p.stats([c])]))
  const head=el(root,"xr-tools")
  const filter=getField(head,t("搜索章节","Search notes"),t("搜索章节或文件夹","Search notes or folders"));filter.type="search"
  const only=keyboardButton(head,"xr-filter",t("已选","Selected"),()=>{chosen=!chosen;draw()})
  only.setAttribute("aria-pressed","false")
  const bulk=keyboardButton(head,"xr-link",t("全选","Select all"),()=>{
   const clear=visible.every(c=>selected.has(c.path))
   for(const c of visible)if(clear)selected.delete(c.path);else selected.add(c.path)
   draw()
  })
  const list=el(root,"xr-note-list")
  list.setAttribute("role","group");list.setAttribute("aria-label",t("选择章节","Choose notes"))
  const footer=el(root,"xr-actions")
  const tally=el(footer,"xr-tally");tally.setAttribute("aria-live","polite")
  const actions=el(footer,"xr-action-buttons")
  if(deck)this.addDeletion(deck,actions,footer)
  keyboardButton(actions,"xr-cancel",t("取消","Cancel"),()=>this.close())
  const commit=()=>{
   const name=field.value.trim()
   let msg=""
   if(!name)msg=t("请填写组名","Enter a group name.")
   else if(p.s.decks.some(g=>g.id!==deck?.id&&g.name.toLocaleLowerCase()===name.toLocaleLowerCase()))msg=t("已有同名背诵组，请换一个名字","This name is already in use. Choose another.")
   if(msg){error.textContent=msg;error.hidden=false;field.focus();return}
   p.commitGroup(deck,name,notes,selected)
   this.close()
  }
  keyboardButton(actions,"mod-cta xr-save",deck?t("保存","Save"):t("创建","Create"),commit)
  let visible=[],chosen=false
  const update=()=>{
   const n=[...selected].reduce((sum,path)=>sum+(stats.get(path)?.n||0),0)
   tally.textContent=t("已选 "+selected.size+" 章 · "+n+" 题",selected.size+" selected · "+n+(n===1?" question":" questions"))
   only.setAttribute("aria-pressed",String(chosen))
   bulk.textContent=visible.length&&visible.every(c=>selected.has(c.path))?t("取消全选","Deselect all"):t("全选","Select all")
   bulk.disabled=!visible.length
  }
  const draw=()=>{
   const term=filter.value.trim().toLowerCase()
   visible=notes.filter(c=>(!chosen||selected.has(c.path))&&c.path.toLowerCase().includes(term))
   list.replaceChildren()
   if(!visible.length)el(list,"xr-empty",!notes.length?t("还没有可加入的章节","No notes available yet"):term?t("没有匹配的章节","No matching notes"):t("还没有选中章节","No notes selected"))
   for(const c of visible){
    const label=el(list,"xr-note",null,"label");label.title=c.path
    const box=el(label,"",null,"input");box.type="checkbox";box.checked=selected.has(c.path)
    box.dataset.note=c.path
    const name=labelOf(c.path),text=el(label,"xr-note-text",null,"span")
    el(text,"xr-note-title",name,"span")
    if(countNames.get(name)>1)el(text,"xr-loc",c.path.slice(0,-name.length-4)||"/","span")
    const ns=stats.get(c.path)
    el(label,"xr-note-stat",ns.n+t(" 题",ns.n===1?" question":" questions"),"span")
    box.onchange=()=>{
     if(box.checked)selected.add(c.path);else selected.delete(c.path)
     if(chosen)draw();else update()
    }
   }
   update()
  }
  field.oninput=()=>{error.hidden=true}
  field.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing&&!footer.hidden){e.preventDefault();commit()}}
  filter.oninput=()=>{draw();list.scrollTop=0}
  filter.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing&&!e.ctrlKey&&!e.metaKey){e.preventDefault();list.querySelector("input")?.click()}}
  root.addEventListener("keydown",e=>{
   if((e.ctrlKey||e.metaKey)&&e.key==="Enter"&&!e.isComposing&&!e.defaultPrevented&&!footer.hidden){
    e.preventDefault();commit()
   }
  })
  draw()
  field.focus()
  if(deck)field.select()
  if(this.seed){
   const anchor=list.querySelector("input:checked")
   if(anchor)root.ownerDocument.defaultView.requestAnimationFrame(()=>{
    if(anchor.isConnected)anchor.closest(".xr-note")?.scrollIntoView?.({block:"center",behavior:"instant"})
   })
  }
 }
}

// Keep command IDs stable so existing Obsidian hotkeys continue to work.
const guideCommands=[
 {id:"quick-group",name:"当前章背诵分组",en:"Choose a group",keys:[{modifiers:["Alt"],key:"g"}],run:p=>p.quickGroup()},
 {id:"new-group",name:"新建背诵组",en:"Create a group",run:p=>p.editGroup(null,p.activeItem())},
 {id:"manage-groups",name:"管理背诵组",en:"Manage groups",run:p=>p.showGroup("pick",null,null)},
 {id:"review-settings",name:"背诵设置",en:"Review settings",run:p=>p.openPreferences()},
 {id:"quick-guide",name:"操作速查 · 打开太空示例",en:"Quick guide · Open Space example",run:p=>p.showSpaceDemo()},
 {id:"random-review",name:"随机跳题",en:"Jump to a random question",run:p=>p.randomReview()}
]
// Each indexed note contributes once, even when it belongs to several groups.
// Finish the first pass before mixing later rounds. A one-check question has
// two chances for each chance of a two-check question. No schedule is stored.
function pickReview(plugin,groupId=null,random=Math.random){
 const groups=new Set(plugin.s.decks.map(g=>g.id))
 const buckets=[[],[],[]]
 let conflicts=0,completed=0,pending=false
 for(const note of plugin.items){
  if(!note.def||note.blocked||!note.members.some(id=>groups.has(id)&&(groupId==null||groupId===id)))continue
  if(plugin.raw.get(note.path)?.list.pending){pending=true;continue}
  for(const q of note.qs){
   if(plugin.skipped(q))continue
   if(q.conflict){conflicts++;continue}
   const round=plugin.mark(q)
   if(round>=3){completed++;continue}
   buckets[round]?.push(q)
  }
 }
 const [fresh,once,twice]=buckets
 // Choose a round before avoiding a repeat. Otherwise a deck with one
 // question in each round would always alternate, losing the preference.
 if(!fresh.length&&pending)return {pending}
 if(!fresh.length&&!once.length&&!twice.length)return {conflicts,completed}
 const round=fresh.length?fresh:random()*(2*once.length+twice.length)<2*once.length?once:twice
 if(round.length>1&&plugin.lastReviewKey){
  const previous=round.findIndex(q=>q.key===plugin.lastReviewKey)
  if(previous>=0)round.splice(previous,1)
 }
 return {question:round[Math.floor(random()*round.length)]}
}
const nextRound=(current,goal)=>current===goal?goal-1:goal
const guideKey=(plugin,name)=>(plugin.manifest?.id||"xigai-mirror")+":guide:"+name
function getGuidePref(plugin,name){
 const key=guideKey(plugin,name)
 try{
  if(plugin.app.loadLocalStorage)return plugin.app.loadLocalStorage(key)
  // Obsidian before 1.8.7 has no vault-scoped local storage API.
  return JSON.parse(window.localStorage.getItem(plugin.app.vault.getName()+":"+key))
 }catch{return null}
}
function setGuidePref(plugin,name,value){
 const key=guideKey(plugin,name)
 try{
  if(plugin.app.saveLocalStorage)plugin.app.saveLocalStorage(key,value)
  else window.localStorage.setItem(plugin.app.vault.getName()+":"+key,JSON.stringify(value))
 }catch{/* In-memory preferences still work. */}
}
// Prefer the app's UI language. A locale is a better signal than a time zone.
function resolveGuideLanguage(mode){
 if(mode==="zh"||mode==="en")return mode
 const host=typeof window==="undefined"?null:window.activeWindow||window
 for(const read of [()=>getLanguage?.(),()=>host?.document.documentElement.lang,
                     ()=>host?.navigator.languages?.[0],()=>host?.navigator.language]){
  try{
   const tag=read()?.trim().toLowerCase().replace(/_/g,"-")
   if(!tag||tag==="und"||!/^[a-z]{2,3}(?:-[a-z0-9]{1,8})*$/.test(tag))continue
   return tag.split("-")[0]==="zh"?"zh":"en"
  }catch{/* A host with no language API can still supply the document locale. */}
 }
 return "en"
}
function setupGuide(plugin){
 const stored=getGuidePref(plugin,"language")
 plugin.guideMode=["zh","en"].includes(stored)?stored:"auto"
 plugin.guideLang=resolveGuideLanguage(plugin.guideMode)
 plugin.guideBlocks=new Set()
 plugin.registerMarkdownCodeBlockProcessor?.("question-review-guide",(source,host,ctx)=>{
  // Only an explicitly empty guide block opts in. Never hide code a user wrote.
  if(source.trim()){el(host,"",source,"pre");return}
  const root=el(host,"xr-demo-guide",null,"section")
  const render=()=>{
   const sourceText=ctx?.getSectionInfo?.(host)?.text??plugin.raw?.get(ctx?.sourcePath)?.list.rev
   const exampleLang=sourceText&&["zh","en"].find(lang=>revision(sourceText).trim()===spaceExample(lang).text.trim())
   renderDemoGuide(root,plugin,exampleLang)
  }
  plugin.guideBlocks.add(render)
  if(MarkdownRenderChild&&ctx?.addChild){
   const owner=new MarkdownRenderChild(host)
   owner.register(()=>plugin.guideBlocks.delete(render))
   ctx.addChild(owner)
  }
  render()
 })
 if(typeof window!=="undefined"&&plugin.registerDomEvent)plugin.registerDomEvent(window,"languagechange",()=>{
  if(plugin.guideMode==="auto")setGuideMode(plugin,"auto",false)
 })
}
function setGuideMode(plugin,mode,persist=true){
 plugin.guideMode=mode
 if(persist)setGuidePref(plugin,"language",mode)
 const next=resolveGuideLanguage(mode)
 if(plugin.guideLang===next)return
 plugin.guideLang=next
 for(const render of plugin.guideBlocks)render()
 plugin.paint()
 plugin.redraw?.()
 plugin.settingsTab?.refreshLanguage()
 if(plugin.s?.pendingRules)plugin.showRuleBanner()
}
// These are ordinary editable notes. Localize the example when it is opened,
// never by translating a user's file or changing the question index.
function spaceExample(language){
 const zh=language==="zh"
 const name=zh?"太空":"Space"
 const rows=zh?[
  ["### 哪颗行星被称为“红色星球”？","火星。"],
  ["Q：地球唯一的天然卫星是什么？","月球。"],
  ["问：离地球最近的恒星是哪颗？","太阳。"],
  ["Q: 阳光从太阳到达地球大约需要多久？","约 8 分 20 秒。"],
  ["#### 太阳系中哪颗行星离太阳最远？","海王星。"]
 ]:[
  ["### Which planet is known as the Red Planet?","Mars."],
  ["Q: What is Earth's only natural satellite?","The Moon."],
  ["Question: Which star is closest to Earth?","The Sun."],
  ["Q: How long does it take for sunlight to reach Earth?","About 8 minutes and 20 seconds."],
  ["#### Which planet is farthest from the Sun?","Neptune."]
 ]
 const text=[zh?"## 太阳系":"## The Solar System",...rows.map(pair=>pair.join("\n")),
  "```question-review-guide\n```\n"].join("\n\n")
 return {name,text}
}
function renderDemoGuide(root,plugin,exampleLang){
 const t=localText(plugin)
 root.replaceChildren()
 root.lang=plugin.guideLang
 const title=t("试一试","Try it out")
 root.setAttribute("aria-label",title)
 const head=el(root,"xr-demo-head")
 el(head,"",title,"strong")
 keyboardButton(head,"xr-demo-open",t("背诵设置","Review settings"),()=>plugin.openPreferences())

 // Render authored text as DOM nodes. Snippets here are never Markdown questions.
 const code=text=>({tag:"code",text}),bold=text=>({tag:"strong",text})
 function line(parent,tag,...parts){
  const node=el(parent,"",null,tag)
  for(const part of parts){
   if(typeof part==="string")node.append(part)
   else el(node,"",part.text,part.tag)
  }
  return node
 }
 const paragraph=(parent,...parts)=>line(parent,"p",...parts)
 const item=(parent,...parts)=>line(parent,"li",...parts)
 if(exampleLang){
  paragraph(root,t(
   "我们在设计这个插件时，希望你能在保留原有笔记习惯的同时，轻松记录自己的复习进度。",
   "We designed this plugin so you could keep track of your reviews without changing the way you take notes."))
  paragraph(root,t(
   "上面五道题用了几种不同的写法。按默认设置，有些题目后面有方格，有些却没有。我们先试着给第一道题打个勾，稍后再看看另外两道题为什么没有方格。",
   "We’ve written the five questions above in a few different ways. With the default settings, you’ll see checkboxes beside some questions but not others. Let’s try the first question, then we’ll come back to the two without boxes."))
 }
 const list=el(root,"xr-demo-list",null,"dl")
 function topic(zh,en){
  el(list,"",t(zh,en),"dt")
  return el(list,"",null,"dd")
 }
 // A block copied to another note must not make claims about that note's totals.
 if(!exampleLang){
  const check=topic("如何打卡和撤销？","How do I record or undo a review?")
  paragraph(check,t(
   "每道题末尾的三个方格分别记录第一遍、第二遍和第三遍复习。勾选第一格，这道题就会计入已背进度。再次点击最后一个已勾选的方格，可以撤销一次打卡。",
   "The three boxes after each question track your first, second and third reviews. Check the first box to count the question as done. Click the last checked box again to undo one review."))
  const match=topic("如何让插件识别更多题目？","How can I include more questions?")
  paragraph(match,t("默认情况下，插件只识别三级标题（H3）和以 ","By default, the plugin recognizes level 3 headings (H3) and lines beginning with "),
   code("Q:"),t(" 或 "," or "),code("Q："),t(" 开头的题目。","."))
  paragraph(match,t(
   "打开背诵设置，在「题目识别」中选中更多标题级别，或添加行首前缀。确认预览中的应背题数后，点击保存。",
   "Open Review settings. Under Question matching, select more heading levels or add line prefixes. Check the question count in the preview, then click Save."))
  const escape=topic("如何避免普通文字被识别为题目？","How can I show a prefix as ordinary text?")
  paragraph(escape,t("如果你希望在行首使用 ","To start a line with "),code("Q:"),
   t("，但不希望它被识别为题目，可以在冒号前插入反斜杠，写成 "," without creating a question, insert a backslash before the colon and type "),
   code("Q\\:"),t("。阅读时仍会正常显示为 ",". In reading view, it still appears as "),code("Q:"),t("。","."))
  return
 }

 const review=topic("如何记录自己的复习进度？","How do I keep track of what I’ve reviewed?")
 paragraph(review,t(
  "先看第一道题。题目末尾有三个方格，分别用来记录第一遍、第二遍和第三遍复习。题目旁的打卡会计入进度，只想练习的话，可以试试本段下方的三个方格。",
  "Take a look at the three boxes at the end of the first question. Each box represents one round of review. These marks count toward your progress. To practice without saving anything, try the boxes at the end of this section."))
 paragraph(review,t(
  "背完这道题，点击第一个方格。如果这是你第一次在这篇笔记里打卡，左侧栏里笔记名旁的进度就会从 ",
  "Once you’ve reviewed the question, click the first box. If this is your first review in this note, you’ll see the count next to its name in the sidebar go from "),
  code("0/3"),t(" 变成 "," to "),code("1/3"),t("。","."))
 paragraph(review,t(
  "下次复习这道题时，勾选第二格。第三遍复习时，再勾选第三格。你会发现，虽然多了两个勾，已背题数却没变。",
  "When you come back to this question, check the second box. Check the third one the next time you review it. You’ll have three checkmarks, but the count in the sidebar will still show one question done."))
 paragraph(review,bold(t("勾选第一格，这道题就算背完了。","Only the first checkmark counts toward your total.")),t(
  "后面两格帮你记住这道题复习过几遍。点错了也没关系，再点一下最后一个勾就能撤销一次。想重新开始，就从右往左依次取消。",
  " The other two help you remember how often you’ve revisited the question. Clicked a box by mistake? Click the last checked box again to undo one review. To start over, uncheck the boxes from right to left."))
 const practice=el(review,"xr-demo-practice")
 el(practice,"",t("试一试 · 不计入进度","Practice · not saved"),"span")
 const sample=el(practice,"xr-ctrl",null,"span")
 styleChecks(sample,plugin.s.options.appearance)
 const outcome=el(practice,"",null,"output")
 let round=0
 const updatePractice=()=>{
  outcome.textContent=t(["未打卡","已完成 1 遍","已完成 2 遍","已完成 3 遍"][round],["Not reviewed","1 review","2 reviews","3 reviews"][round])
  for(const [i,tick] of ticks.entries()){
   tick.setAttribute("aria-pressed",String(i<round))
   tick.setAttribute("aria-label",round===i+1?t("撤销一次","Undo one review"):t("记为 "+(i+1)+" 遍","Set review count to "+(i+1)))
  }
 }
 const ticks=colors.map((color,i)=>{
  const tick=keyboardButton(sample,"xr-btn","✓",()=>{round=nextRound(round,i+1);updatePractice()})
  tick.style.setProperty("--xr-color",color)
  return tick
 })
 updatePractice()

 const jump=topic("下一道背哪题？","What should I review next?")
 paragraph(jump,t(
  "在左侧背诵组旁点击交叉箭头，就能在这一组里随机抽一道题。想把所有组混在一起，打开命令面板，搜索「随机跳题」。同一篇笔记加进两个组，也只算一次。",
  "Click the shuffle icon next to a group in the sidebar to draw a question from that group. To mix all your groups, run Jump to a random question from the command palette. A note in two groups still gets counted just once."))
 paragraph(jump,t(
  "先抽还没打过勾的题。等每道题都背过一遍，抽到一勾题的机会比二勾题大。三勾题、免背题和重名冲突题都会跳过。跳转只带你找到题目，想好答案后再自己打勾。",
  "You’ll see questions with no checks first. Once you’ve covered them all, questions with one check come up more often than those with two. Questions with three checks, skipped questions and unresolved duplicates stay out of the draw. You decide when to add a checkmark."))
 paragraph(jump,t(
  "想用键盘抽题？在「背诵设置 → 自定义快捷键」里选「随机跳题」，点「配置」，再按你习惯的组合键。",
  "Prefer the keyboard? In Review settings, select Jump to a random question under Customize hotkeys. Click Configure, then assign a shortcut in Obsidian."))

 const match=topic("为什么五道题里只有三道题可以打卡？","Why do only three of the five questions have checkboxes?")
 paragraph(match,t(
  "现在回到开头的疑问。插件怎么知道笔记里哪一行是题目呢？默认情况下，它会识别下面两种写法。",
  "Let’s go back to the two questions we skipped. How does the plugin tell which lines in a note are questions? By default, it looks for two things."))
 const formats=el(match,"",null,"ul")
 item(formats,t("三级标题（H3）。在行首输入 ","A level 3 heading (H3). Type "),code("###"),t("，加一个空格，再写题目。"," followed by a space, then write your question."))
 item(formats,t("以 ","A line that starts with "),code("Q:"),t(" 或 "," or "),code("Q："),t(" 开头的题目。","."))
 // The UI language may change without translating the open note.
 const prefix=exampleLang==="zh"?"问：":"Question:"
 paragraph(match,t(
  "再看第三道题，问的是哪颗恒星离地球最近。它的开头是 ",
  "Look at the question about the nearest star. It starts with "),code(prefix),t(
  "。最后一道关于海王星的题目则用了四级标题（H4）。这两种写法都很常见，我们还需要告诉插件怎样识别它们。",
  ". The last question, about Neptune, is a level 4 heading (H4). Both are perfectly reasonable ways to write a question. We just haven’t told the plugin to recognize them yet."))
 const steps=el(match,"",null,"ol")
 item(steps,t("点击左侧「背诵组」旁的设置按钮，打开","In the sidebar, click the settings icon next to Review groups to open "),bold(t("背诵设置","Review settings")),t("。","."))
 item(steps,t("在「题目识别」中保留三级标题（H3），再选中四级标题（H4）。","Under Question matching, leave H3 selected and select H4 as well."))
 item(steps,t("在「行首前缀」末尾加一个逗号，再输入 ","In Line prefixes, add a comma after the last entry, then type "),code(prefix),t("。","."))
 item(steps,t("检查预览中的题数，点击","Check the preview, click "),bold(t("保存","Save")),t("，回到这篇笔记。",", and return to this note."))
 paragraph(match,t("你会发现，这篇笔记中可识别的题目从 ","You should now see boxes beside all five questions. The number of questions recognized in this note has gone "),
  bold(t("3 道增加到了 5 道","from 3 to 5")),t("。","."))
 paragraph(match,t(
  "保存后，窗口顶部会显示题数变化。想继续用这套规则，点「保留」再确认。只想试一试，可以选「恢复原规则」。两种操作都能先返回查看，点「×」也会先问你是否保留。",
  "After you save, the bar at the top shows how the count changed. Choose Keep to use the new rules or Restore previous rules if you were just trying them out. You can go back before you confirm. Even the × asks before keeping your changes."))
 paragraph(match,t(
  "如果你已经整理了不少学习资料，可以把平时写题目用的前缀加进来，省去逐题修改的麻烦。答案写在题目下方即可。识别规则会应用到当前库里的其他笔记，保存前看到的预览题数也包括它们。",
  "If you already have study notes, you can add the prefixes you use there and save yourself the trouble of rewriting every question. Write your answer below the question. These settings apply to the whole vault, so the preview also counts questions in your other notes."))

 const escape=topic("如果只是想在行首写下「Q:」，该怎么办？","What if I want to write “Q:” without creating a review question?")
 paragraph(escape,t("假设你正在整理一篇宇航员的采访记录，里面有这样一段对话。","Imagine you’re taking notes on an interview with an astronaut. Part of your note might look like this."))
 const quote=el(escape,"xr-demo-quote",null,"blockquote")
 const question=t("从太空中看地球是什么样子的？","What did Earth look like from space?")
 paragraph(quote,"Q: "+question)
 paragraph(quote,t("A: 那是我见过的最美的景象。","A: It was the most beautiful thing I’d ever seen."))
 paragraph(escape,t("如果直接把这段对话写进正文，第一行开头的 ","If you type this conversation as plain text, the "),code("Q:"),t(
  " 会让插件把它当成一道题。你只想记下这段对话时，可以在编辑模式下给冒号前面加一个反斜杠，写成 ",
  " at the start of the first line tells the plugin to count it as a question. To keep it as part of the interview, put a backslash before the colon when editing the note. Type "),code("Q\\:"),t("。","."))
 line(escape,"pre",code("Q\\: "+question))
 paragraph(escape,t("切换回阅读模式，反斜杠就会隐藏，行首仍然显示 ","In reading view, the backslash disappears. You’ll still see "),code("Q:"),t(
  "。这行文字后面不会出现方格，也不会计入背诵进度。",
  " at the start of the line, but there won’t be any checkboxes and the line won’t count toward your progress."))

 const groups=topic("怎么安排自己的复习范围？","How do I choose what to review?")
 paragraph(groups,t(
  "如果想把几篇笔记放在一起复习，点击左侧的「＋ 新建组」，填好组名，勾选笔记后点击「创建」。要调整当前笔记的分组，点击右下角的分组按钮，再点组名。一篇笔记可以加入多个组，打卡记录共用。",
  "To review several notes together, click + New group in the sidebar, give the group a name, select your notes, and click Create. To add or remove the current note, click the group picker at the bottom right and choose a group. If a note belongs to several groups, your progress follows it across all of them."))
 paragraph(groups,t(
  "有些题暂时不用背？右键点击题目，选择「免背此题」。要跳过整节，右键点击二级标题，选择「本节全部免背」。想恢复逐题选择时，在同一处选「按条目管理」。",
  "If you don’t need to study a question, right-click it and choose Skip this question. To skip a whole section, right-click its level 2 heading and choose Skip this entire section. Choose Use question settings in the same menu to go back to deciding question by question."))
 paragraph(groups,t(
  "经常调整分组的话，在「背诵设置 → 自定义快捷键」里选择「当前章背诵分组」，点击「配置」就能在 Obsidian 里设置组合键。打开分组菜单后，按组名前的数字即可选组，按 ",
  "If you move notes between groups often, select Choose a group under Review settings → Customize hotkeys. Click Configure to assign a shortcut in Obsidian. Once the picker opens, press the number beside a group to select it, or press "),code("C"),t(" 可以新建组。"," to create a group."))
 paragraph(groups,t(
  "删除背诵组时，默认会保留打卡记录。如果你已经结束这轮复习，也可以勾选同时清除本组独有的打卡记录。其他组仍在使用的笔记会保留进度，笔记原文也不会被删掉。",
  "Deleting a group keeps your review history by default. If you’re finished with it, you can also delete the records for notes that belong only to that group. Notes in other groups keep their progress. Your notes stay in the vault."))
 const keys=el(groups,"xr-demo-keys")
 guideBindings(plugin).then(({keys:bindings,known})=>{
  if(!known||!root.contains(keys))return
  const pick=bindings["quick-group"][0],create=bindings["new-group"][0]
  function hint(label,shortcut,then){
   if(!shortcut)return
   const row=el(keys,"xr-demo-key")
   el(row,"",label,"span")
   el(row,"",shortcut,"kbd")
   if(then){row.append(" → ");el(row,"",then,"kbd")}
  }
  hint(t("随机跳题","Jump to a random question"),bindings["random-review"][0])
  hint(t("新建背诵组","Create a group"),create||pick,create?null:"C")
  hint(t("加入或移出当前笔记","Add or remove this note"),pick,"1–9")
 })
}
function settingsEntry(plugin,head){
 const zh=plugin.guideLang==="zh"
 const gear=keyboardButton(head,"xr-settings-open","⚙",()=>plugin.openPreferences())
 gear.title=zh?"背诵设置":"Review settings"
 gear.setAttribute("aria-label",gear.title)
 if(setIcon){gear.textContent="";setIcon(gear,"settings-2");if(!gear.firstChild)gear.textContent="⚙"}
}
function asKeycap(combo,mac){
 if(!Array.isArray(combo?.modifiers)||!combo.key)return ""
 const aliases={Mod:mac?"Cmd":"Ctrl",Meta:mac?"Cmd":"Win",Alt:mac?"Option":"Alt",Control:"Ctrl"}
 const key=combo.key===" "?"Space":combo.key.length===1?combo.key.toUpperCase():combo.key
 return [...combo.modifiers.map(m=>aliases[m]||m),key].join(" + ")
}
async function guideBindings(plugin){
 const {vault}=plugin.app,mac=!!Platform?.isMacOS
 const prefix=(plugin.manifest?.id||"xigai-mirror")+":"
 let saved={},known=true
 // Only the plugin's own bindings are displayed. Never edit hotkeys.json.
 if(vault?.adapter&&vault.configDir){
  try{
   const path=vault.configDir+"/hotkeys.json"
   if(await vault.adapter.exists(path))saved=JSON.parse(await vault.adapter.read(path))||{}
  }catch{known=false}
 }
 const keys={}
 for(const cmd of guideCommands){
  const value=saved[prefix+cmd.id]
  const combos=Array.isArray(value)?value:cmd.keys||[]
  keys[cmd.id]=combos.map(c=>asKeycap(c,mac)).filter(Boolean)
 }
 return {keys,known}
}
// Opening the native pane is optional. Keep the written steps for other app versions.
async function openHotkeyPane(app,query){
 const setting=app.setting
 if(typeof setting?.open!=="function"||typeof setting.openTabById!=="function")return false
 try{
  if(!setting.activeTab)await setting.open()
  const tab=await setting.openTabById("hotkeys")
  const target=tab||setting.activeTab
  if(target?.id==="hotkeys"||target===tab){
   if(typeof target?.setQuery==="function")target.setQuery(query)
   else if(target?.searchComponent?.setValue){
    target.searchComponent.setValue(query)
    const input=target.searchComponent.inputEl
    if(input)input.dispatchEvent(new input.ownerDocument.defaultView.Event("input",{bubbles:true}))
   }
  }
  return true
 }catch{return false}
}
// Language is a device preference. Switching it must not commit vault edits.
function languagePicker(parent,plugin,t){
 const row=preferenceRow(parent,t("界面语言","Language"))
 const group=el(row,"xr-h-langs",null,"span")
 group.setAttribute("role","group")
 group.setAttribute("aria-label",t("界面语言","Language"))
 for(const [mode,label] of [["auto",t("自动","Auto")],["zh","中文"],["en","English"]]){
  const button=keyboardButton(group,"xr-h-lang",label,()=>{
   if(plugin.guideMode===mode)return
   const container=parent.closest(".xr-settings-page").parentElement
   setGuideMode(plugin,mode)
   // Switching between Auto and the current language may not rebuild the dialog.
   for(const item of group.children)item.setAttribute("aria-pressed",String(item.dataset.mode===mode))
   container?.querySelector(".xr-h-lang[aria-pressed=true]")?.focus({preventScroll:true})
  })
  button.dataset.mode=mode
  button.lang=mode==="auto"?plugin.guideLang:mode
  button.setAttribute("aria-pressed",String(mode===plugin.guideMode))
  if(mode==="auto")button.title=t("跟随 Obsidian 或系统语言","Follow Obsidian or system language")
 }
}
function hotkeySettings(parent,tab,t){
 const plugin=tab.p
 const section=el(parent,"xr-h-config",null,"section")
 const row=el(section,"xr-h-action")
 const label=t("自定义快捷键","Customize hotkeys")
 el(row,"xr-pref-label",label,"span")
 const command=el(row,"dropdown",null,"select")
 command.setAttribute("aria-label",label)
 for(const [index,cmd] of guideCommands.entries())el(command,"",t(cmd.name,cmd.en),"option").value=String(index)
 command.selectedIndex=tab.hotkeyIndex||0
 const assigned=el(row,"xr-h-assigned")
 assigned.setAttribute("aria-live","polite")
 const selected=()=>guideCommands[command.selectedIndex]
 const query=()=>t(selected().name,selected().en)
 const go=keyboardButton(row,"xr-h-settings",t("配置","Configure"),async()=>{
  go.disabled=true
  tab.keepDraft=true
  const opened=await openHotkeyPane(plugin.app,query())
  go.disabled=false
  if(!opened&&row.isConnected){
   tab.keepDraft=false
   manual.hidden=false
   refresh()
  }
 })
 go.title=t("在 Obsidian 快捷键设置中修改","Configure in Obsidian’s hotkey settings")
 go.setAttribute("aria-label",go.title)
 const manual=el(section,"xr-h-copy")
 manual.hidden=typeof plugin.app.setting?.openTabById==="function"
 go.hidden=!manual.hidden
 let bindings
 const refresh=()=>{
  assigned.replaceChildren()
  const combos=bindings?.keys[selected().id]
  if(bindings?.known&&combos.length)for(const combo of combos)el(assigned,"",combo,"kbd")
  else assigned.textContent=bindings?.known?t("未绑定","Unassigned"):t("在设置中查看","Check in Settings")
  if(!manual.hidden){
   manual.replaceChildren()
   manual.append(t("在 Obsidian 的「设置 → 快捷键」中搜索 ","In Obsidian, open Settings → Hotkeys and search for "))
   el(manual,"xr-h-query",query(),"strong")
   manual.append(t("。点击命令旁的「＋」，按下想用的组合键。",". Click + next to the command and press your shortcut."))
  }
 }
 command.onchange=()=>{tab.hotkeyIndex=command.selectedIndex;refresh()}
 refresh()
 guideBindings(plugin).then(data=>{
  if(!tab.containerEl.contains(section))return
  bindings=data
  refresh()
 })
}

// Each section owns a draft. Only a validated Save applies it to this vault.
const preferenceSections=[]
function preferenceHeader(root,title,resetClass,reset,translate){
 const head=el(root,"xr-pref-head")
 el(head,"",title,"h3")
 const button=keyboardButton(head,"xr-pref-reset "+resetClass,translate("恢复默认","Reset"),reset)
 button.setAttribute("aria-label",title+" · "+button.textContent)
}
function preferenceRow(root,title){
 const row=el(root,"xr-pref-row")
 el(row,"xr-pref-label",title,"span")
 return el(row,"xr-pref-control")
}
preferenceSections.push({
 order:10,css:"xr-match-prefs",
 build(root,p,t,validate,saved,form){
  const win=root.ownerDocument.defaultView
  const initial=matchingRules(p.s.options)
  let draft=initial,timer,pending=false,approvalVersion
  const changed=()=>JSON.stringify(initial)!==JSON.stringify(draft)
  const valid=()=>!pending&&!!(draft.levels.length||draft.prefixes.length)&&(warning.hidden||confirm.checked)
  preferenceHeader(root,t("题目识别","Question matching"),"xr-match-reset",()=>load(matchingRules()),t)
  if(p.s.pendingRules){
   const review=keyboardButton(root,"xr-pending-hint",t("上一次规则更改尚未确认，点击查看","Review your previous change before editing the rules again"),()=>{
    p.settingsTab.keepDraft=true
    p.app.setting.close()
    p.showRuleBanner()
   })
   root.querySelector(".xr-match-reset").disabled=true
   review.title=t("返回笔记，选择保留或恢复","Return to your notes to keep or restore the rules")
  }
  const heading=t("标题级别","Heading levels"),line=t("行首前缀","Line prefixes")
  const levels=preferenceRow(root,heading)
  levels.classList.add("xr-levels")
  levels.setAttribute("role","group")
  levels.setAttribute("aria-label",heading)
  const buttons=[1,2,3,4,5,6].map(n=>{
   const b=keyboardButton(levels,"xr-choice xr-level","H"+n,()=>{
    b.setAttribute("aria-pressed",String(b.getAttribute("aria-pressed")!=="true"))
    update()
   })
   b.dataset.level=String(n)
   b.title=t(n+" 级标题","Heading "+n)+" · "+"#".repeat(n)
   b.setAttribute("aria-label",b.title)
   return b
  })
  const prefixes=el(preferenceRow(root,line),"xr-prefixes",null,"input")
  if(p.s.pendingRules){
   prefixes.disabled=true
   for(const button of buttons)button.disabled=true
  }
  prefixes.type="text"
  prefixes.spellcheck=false
  prefixes.setAttribute("aria-label",line)
  prefixes.placeholder=t("例  Q：, Q:, 问：","e.g. Q:, Q：, Question:")
  const note=el(root,"xr-match-note")
  const hint=t("用逗号分隔，留空关闭前缀匹配","Comma-separated. Leave blank to disable.")
  el(note,"xr-match-hint",hint,"span")
  prefixes.title=hint
  const count=el(note,"xr-match-count",null,"span")
  count.setAttribute("aria-live","polite")
  const warning=el(root,"xr-match-warning",null,"label")
  const confirm=el(warning,"xr-conflict-confirm",null,"input")
  confirm.type="checkbox"
  const detail=el(warning,"",null,"span")
  warning.hidden=true
  confirm.onchange=validate
  function preview(){
   win.clearTimeout(timer)
   pending=false
   const empty=!draft.levels.length&&!draft.prefixes.length
   count.classList.toggle("xr-match-empty",empty)
   warning.hidden=true
   if(empty)count.textContent=t("请至少保留一种规则","Choose at least one rule")
   else{
    const {total,conflicts,newConflicts}=p.previewMatching(draft,form.scope())
    count.textContent=t("应背 "+total+" 题",total+" to review")+(conflicts?t(" · 重复 "+conflicts," · "+conflicts+" duplicates"):"")
    if(newConflicts){
     if(approvalVersion!==p.version)confirm.checked=false
     approvalVersion=p.version
     warning.hidden=false
     detail.textContent=t("有 "+newConflicts+" 道题会重名。我已了解，重名期间会暂停打卡，保留新规则将清除这些题的打卡和单题免背记录。",
      newConflicts+" questions will conflict. I understand that reviews will be paused for duplicates and keeping these rules will clear their marks and individual exclusions.")
    }
   }
   validate()
  }
  function update(delay=false){
   draft=matchingRules({levels:buttons.filter(b=>b.getAttribute("aria-pressed")==="true").map(b=>Number(b.dataset.level)),prefixes:splitList(prefixes.value)})
   confirm.checked=false
   win.clearTimeout(timer)
   if(!delay)return preview()
   warning.hidden=true
   pending=true
   count.textContent="…"
   validate()
   timer=win.setTimeout(preview,135)
  }
  function load(rules){
   for(const b of buttons)b.setAttribute("aria-pressed",String(rules.levels.includes(Number(b.dataset.level))))
   prefixes.value=rules.prefixes.join(", ")
   update()
  }
  form.refreshScope=()=>update(true)
  prefixes.oninput=()=>update(true)
  if(saved){
   load(saved.rules)
   prefixes.value=saved.text
   if(!warning.hidden&&saved.approved===p.version)confirm.checked=true
  }else load(initial)
  return {snapshot:()=>({rules:draft,text:prefixes.value,approved:confirm.checked?approvalVersion:null}),
   valid,check:preview,changed,reindex:true,apply:patch=>{patch.matching=draft},dispose:()=>win.clearTimeout(timer)}
 }
})
const lookDefaults={size:8.5,shape:"square",colors:[null,null,null]}
function checkmarkLook(value){
 const size=Number(value?.size)
 return {
  size:Number.isFinite(size)&&size>=8&&size<=24?Math.round(size*2)/2:lookDefaults.size,
  shape:["square","circle","tick"].includes(value?.shape)?value.shape:lookDefaults.shape,
  colors:colors.map((_,i)=>{
   const hex=value?.colors?.[i]
   return typeof hex==="string"&&/^#[0-9a-f]{6}$/i.test(hex)?hex.toLowerCase():null
  })
 }
}
function checkmarkInk(hex){
 const channels=hex.slice(1).match(/../g).map(pair=>{
  const v=parseInt(pair,16)/255
  return v<=.04045?v/12.92:((v+.055)/1.055)**2.4
 })
 return .2126*channels[0]+.7152*channels[1]+.0722*channels[2]>.179?"#000000":"#ffffff"
}
const roundNames=["first","second","third"]
function styleChecks(node,value){
 const look=checkmarkLook(value)
 node.setAttribute("data-shape",look.shape)
 node.style.setProperty("--xr-size",look.size+"px")
 for(const [i,name] of roundNames.entries()){
  const key="--xr-"+name,hex=look.colors[i]
  if(hex){
   node.style.setProperty(key,hex)
   node.style.setProperty(key+"-ink",checkmarkInk(hex))
  }else{
   node.style.removeProperty?.(key)
   node.style.removeProperty?.(key+"-ink")
  }
 }
}
preferenceSections.push({
 order:20,css:"xr-look-prefs",
 build(root,p,t,validate,saved){
  const original=checkmarkLook(p.s.options.appearance)
  let draft=checkmarkLook(saved?.draft||original),round=saved?.round??3
  preferenceHeader(root,t("打卡外观","Checkmarks"),"xr-look-reset",()=>{
   draft=checkmarkLook(lookDefaults)
   render()
  },t)
  const example=el(root,"xr-appearance-sample")
  el(example,"xr-example-label",t("预览","Preview"),"span")
  const sample=el(example,"xr-ctrl",null,"span")
  const track=el(example,"xr-track",null,"span")
  track.setAttribute("aria-hidden","true")
  const ticks=colors.map((color,i)=>{
   const tick=keyboardButton(sample,"xr-btn","",()=>{round=nextRound(round,i+1);render()})
   tick.setAttribute("aria-label",t("预览第 "+(i+1)+" 遍","Preview pass "+(i+1)))
   tick.style.setProperty("--xr-color",color)
   const fill=el(track,"xr-fill",null,"span")
   fill.style.width=[90,60,30][i]+"%";fill.style.background=color
   return tick
  })
  const slideRow=preferenceRow(root,t("大小","Size"))
  const slider=el(slideRow,"xr-size",null,"input")
  slider.type="range";slider.min="8";slider.max="24";slider.step="0.5"
  slider.setAttribute("aria-label",t("对勾大小","Checkmark size"))
  const amount=el(slideRow,"xr-size-value",null,"output")
  slider.oninput=()=>{draft.size=Number(slider.value);render()}
  const shapes=preferenceRow(root,t("样式","Style"))
  shapes.classList.add("xr-shapes")
  const shapeButtons=[["square",t("方形","Square")],["circle",t("圆形","Circle")],["tick",t("仅对勾","Tick only")]].map(([shape,label])=>{
   const control=keyboardButton(shapes,"xr-choice xr-shape",label,()=>{draft.shape=shape;render()})
   control.dataset.shape=shape
   return control
  })
  const swatches=preferenceRow(root,t("各遍颜色","Pass colors"))
  swatches.classList.add("xr-swatches")
  const fields=roundNames.map((name,i)=>{
   const label=el(swatches,"xr-swatch",null,"label")
   const text=t(["首遍","二遍","三遍"][i],"Pass "+(i+1))
   const input=el(label,"xr-color",null,"input")
   input.type="color";input.dataset.round=String(i+1);input.setAttribute("aria-label",text)
   el(label,"",text,"span")
   input.oninput=input.onchange=()=>{draft.colors[i]=input.value;render()}
   return input
  })
  function render(){
   slider.value=String(draft.size)
   amount.textContent=draft.size+" px"
   slider.setAttribute("aria-valuetext",amount.textContent)
   styleChecks(sample,draft);styleChecks(track,draft)
   const computed=root.ownerDocument.defaultView.getComputedStyle(sample)
   const fallback=root.closest(".theme-light")?["#00885c","#bb6800","#c01969"]:["#26e394","#ffce25","#ff60a6"]
   for(const [i,tick] of ticks.entries()){
    tick.setAttribute("aria-pressed",String(round>i))
    const color=computed.getPropertyValue("--xr-"+roundNames[i]).trim()
    const hex=draft.colors[i]||(/^#[0-9a-f]{6}$/i.test(color)?color:fallback[i])
    if(fields[i].value!==hex)fields[i].value=hex
    fields[i].title=hex.toUpperCase()
   }
   for(const button of shapeButtons)button.setAttribute("aria-pressed",String(draft.shape===button.dataset.shape))
   validate()
  }
  render()
  return {snapshot:()=>({draft,round}),valid:()=>true,changed:()=>JSON.stringify(original)!==JSON.stringify(draft),
   apply:patch=>{patch.appearance=checkmarkLook(draft)}}
 }
})

preferenceSections.push({
 order:5,css:"xr-scope-prefs",
 build(root,p,t,validate,saved,form){
  const initial=p.s.options
  preferenceHeader(root,t("背诵范围","Review scope"),"xr-scope-reset",()=>{
   load({...defaults,autoGroup:p.s.decks[0]?.id||0})
   form.refreshScope()
  },t)
  const group=t("自动加入","Default review group")
  const def=el(preferenceRow(root,group),"xr-default-group dropdown",null,"select")
  def.setAttribute("aria-label",group)
  el(def,"",t("手动加入","Add manually"),"option").value="0"
  for(const g of p.s.decks)el(def,"",g.name,"option").value=String(g.id)
  function text(title,cls,placeholder){
   const input=getField(preferenceRow(root,title),title,placeholder)
   input.classList.add(cls)
   return input
  }
  const sections=text(t("跳过的小节","Skipped sections"),"xr-omit-sections",t("小节标题，用逗号分隔","Section headings, separated by commas"))
  const files=text(t("忽略的文件名关键词","Ignore filenames containing"),"xr-omit-files",t("关键词，用逗号分隔","Keywords, separated by commas"))
  const values=()=>({autoGroup:Number(def.value),omitSections:sections.value.trim(),omitFiles:files.value.trim()})
  const changed=()=>Object.entries(values()).some(([key,value])=>initial[key]!==value)
  form.scope=values
  function load(options){
   def.value=String(options.autoGroup)
   if(def.selectedIndex<0)def.value=String(initial.autoGroup||0)
   sections.value=options.omitSections
   files.value=options.omitFiles
  }
  load(saved||initial)
  def.onchange=sections.oninput=files.oninput=()=>form.refreshScope()
  return {snapshot:()=>({...values(),omitSections:sections.value,omitFiles:files.value}),valid:()=>true,
   changed,reindex:true,apply:patch=>Object.assign(patch,values())}
 }
})

// The Obsidian settings tab is the only owner of editable preferences.
// A temporary jump to Hotkeys or the example may hide the tab mid-edit.
class Options extends (PluginSettingTab||class{}){
 constructor(app,plugin){super(app,plugin);this.p=plugin}
 detach(){
  for(const part of this.parts||[])part.dispose?.()
  this.parts=null
 }
 snapshot(){
  return this.parts?.map(part=>part.snapshot())
 }
 hide(){
  if(!this.parts)return
  this.pending=this.keepDraft&&this.parts.some(part=>part.changed())?this.snapshot():null
  this.keepDraft=false
  this.detach()
 }
 display(){
  const snapshot=this.snapshot()||this.pending
  this.pending=null
  this.keepDraft=false
  this.render(snapshot)
 }
 refreshRules(){
  const draft=this.snapshot()||this.pending
  if(draft){
   // An external resolution must not reapply the superseded draft.
   const index=[...preferenceSections].sort((a,b)=>a.order-b.order).findIndex(s=>s.css==="xr-match-prefs")
   draft[index]=null
   if(this.parts)this.render(draft)
  }
 }
 refreshLanguage(){
  if(!this.parts||this.busy||this.page.lang===this.p.guideLang)return
  this.render(this.snapshot())
 }
 render(snapshot){
  const p=this.p,root=this.containerEl,t=localText(p)
  const top=root.scrollTop
  this.detach()
  root.replaceChildren()
  const page=this.page=el(root,"xr-prefs xr-settings-page")
  page.lang=p.guideLang
  const head=el(page,"xr-settings-head")
  el(head,"",t("背诵设置","Review settings"),"h2")
  const example=keyboardButton(head,"xr-space-open",t("操作速查","Quick guide"),async()=>{
   example.disabled=true
   this.keepDraft=true
   const file=await p.showSpaceDemo()
   const settings=p.app.setting
   if(file&&this.page===page&&settings?.activeTab===this)settings.close?.()
   else this.keepDraft=false
   example.disabled=false
  })
  example.title=t("打开太空示例。首次打开会在当前库创建示例笔记。","Open the Space example. The first visit creates a note in this vault.")
  const body=el(page,"xr-pref-body")
  const device=el(body,"xr-pref-section xr-device-prefs",null,"section")
  languagePicker(device,p,t)
  hotkeySettings(device,this,t)
  const footer=el(page,"xr-pref-foot")
  const message=el(footer,"xr-pref-message",null,"span")
  message.setAttribute("role","status")
  keyboardButton(footer,"xr-prefs-cancel",t("取消","Cancel"),()=>this.render())
  const save=keyboardButton(footer,"xr-prefs-save mod-cta",t("保存","Save"),()=>this.submit())
  const parts=this.parts=[]
  const validate=()=>{
   const dirty=parts.some(part=>part.changed())
   footer.hidden=!dirty&&!this.busy
   save.disabled=!!this.busy||!dirty||parts.some(part=>!part.valid())
   page.inert=!!this.busy
   message.classList.remove("xr-pref-error")
   message.textContent=this.busy?t("正在保存…","Saving…"):t("有未保存的修改","Unsaved changes")
  }
  this.validate=validate
  this.saveButton=save
  this.message=message
  const form={}
  for(const section of [...preferenceSections].sort((a,b)=>a.order-b.order)){
   const host=el(body,"xr-pref-section "+section.css,null,"section")
   parts.push(section.build(host,p,t,validate,snapshot?.[parts.length],form))
  }
  validate()
  root.scrollTop=top
 }
 async submit(){
  if(this.busy||!this.parts)return
  for(const part of this.parts)part.check?.()
  this.validate()
  if(this.saveButton.disabled)return
  this.busy=true
  this.validate()
  try{
   const changes=this.parts.filter(part=>part.changed())
   const patch={}
   for(const part of changes)part.apply?.(patch)
   const review=!!patch.matching
   await this.p.savePreferences(patch,changes.some(part=>part.reindex),review?"start":null)
   this.busy=false
   this.pending=null
   if(review){
    const settings=this.p.app.setting
    if(settings?.activeTab===this)settings.close()
    this.p.showRuleBanner()
   }else if(this.parts)this.render()
  }catch(error){
   this.busy=false
   const failure=error?.code==="INDEX_PENDING"?indexPendingMessage(this.p):
    localText(this.p)("保存失败，请重试","Couldn’t save. Try again.")
   if(!this.parts){if(Notice)new Notice(failure);return}
   this.validate()
   this.message.textContent=failure
   this.message.classList.add("xr-pref-error")
  }
 }
}
module.exports=class Study extends Plugin{
 async onload(){
  const stored=await this.loadData()||{}
  this.s={documents:{},legacySections:{},sections:{},groups:{},folders:{},marks:{},skip:{},...stored,options:{...defaults,...stored.options}}
  // Expanding an old vault's rules without a preview could clear duplicate
  // progress. Retain its old scope until the user opts in via Reset or Edit.
  if(!this.s.options.matching){
   const tracked=Object.keys(this.s.marks).length||Object.keys(this.s.skip).length
   this.s.options.matching=matchingRules(tracked?legacyMatching:undefined)
  }
  setupGuide(this)
  if(!stored.decks&&!stored.options?.first&&this.guideLang==="en")this.s.options.first="Main"
  setupGroups(this.s)
  this.seq=0;this.raw=new Map();this.items=[];this.idx=new Map();this.version=0;this.queue=Promise.resolve()
  this.bar=this.addStatusBarItem();this.bar.classList.add("xr-status")
  const w=this.app.workspace,v=this.app.vault,cache=this.app.metadataCache
  this.registerGroups()
  this.registerChoices(w)
  this.obs=new MutationObserver(()=>this.schedule())
  for(const ev of ["layout-change","file-open","active-leaf-change"])this.registerEvent(w.on(ev,()=>this.schedule()))
  this.registerEvent(v.on("rename",(f,old)=>{this.rename(old,f.path);this.refresh()}))
  this.registerEvent(v.on("create",()=>this.refresh()))
  this.registerEvent(v.on("delete",f=>{
   if(this.dead||!this.ready||!f?.path)return
   this.seq++
   if(this.forget(f.path))this.persist()
   this.invalidate();this.refresh()
  }))
  if(cache){
   this.registerEvent(cache.on("resolved",()=>this.refresh()))
   this.registerEvent(cache.on("changed",(f,text,meta)=>{
    if(!this.ready||f.extension!=="md")return
    if(v.getAbstractFileByPath&&v.getAbstractFileByPath(f.path)!==f)return
    const list=headers(text,meta,this.s.options)
    list.pending=!meta?.sections
    this.raw.set(f.path,{stamp:this.stamp(f),list})
    if(this.index(f,this.raw.get(f.path).list))this.persist()
    this.invalidate()
   }))
  }
  if(PluginSettingTab){
   this.settingsTab=new Options(this.app,this)
   this.addSettingTab(this.settingsTab)
   this.registerEvent(w.on("file-menu",(menu,file)=>{
    if(file.extension&&file.extension!=="md")return
    if(file.extension==="md"){
     const c=this.idx.get(file.path)
     if(!c?.qs.length||c.blocked)return
    }
    menu.addItem(item=>this.fileMenu(item,file))
   }))
  }
  addEditor(this)
  w.onLayoutReady(()=>{
   if(this.dead)return
   this.ready=true
   this.loadNotes()
   if(this.s.pendingRules)this.showRuleBanner()
  })
 }
 restoreDisplaced(draft){
  // Restore only records that matching displaced, never later changes to the same key.
  for(const field of ["marks","skip"]){
   const entries=this.s.pendingRules?.removed?.[field]
   if(!entries)continue
   for(const [key,value] of Object.entries(entries)){
    if(!Object.hasOwn(draft[field],key))draft[field][key]=value
   }
  }
 }
 previewMatching(value,scope={},restore=false){
  // Analyse a separate state: even duplicate cleanup and legacy upgrades stay private.
  const options={...this.s.options,...scope,matching:matchingRules(value)}
  if(!restore&&Object.keys(scope).every(k=>scope[k]===this.s.options[k])&&JSON.stringify(options.matching)===JSON.stringify(matchingRules(this.s.options))){
   let total=0,conflicts=0
   for(const c of this.idx.values())if(c.def)for(const q of c.qs){
    if(this.skipped(q))continue
    total++
    if(q.conflict)conflicts++
   }
   return {total,conflicts,newConflicts:0}
  }
  const draft={...this.s,options,unmatched:[]}
  for(const field of ["marks","skip","sections","legacySections"])draft[field]={...this.s[field]}
  if(restore)this.restoreDisplaced(draft)
  const old=legacyByFile(draft)
  let total=0,conflicts=0,newConflicts=0
  for(const [path,{list}] of this.raw){
   const next=analyse({path},list,draft,old)
   const prev=this.idx.get(path)
   const previous=new Set(prev?.entries.filter(q=>q.conflict).map(q=>q.line))
   for(const row of next.entries)if(row.conflict&&!previous.has(row.line))newConflicts++
   if(next.def)for(const q of next.qs)if(!this.skipped(q,draft)){
    total++
    if(q.conflict)conflicts++
   }
  }
  return {total,conflicts,newConflicts}
 }
 applyMatching(value,patch={}){
  return this.savePreferences({...patch,matching:matchingRules(value)},true)
 }
 overall(q,state=this.s){
  const mode=state.documents?.[q.path]
  if(mode!=null)return mode
  if(q.sectionKey&&!state.legacySections?.[q.sectionKey])return state.sections[q.sectionKey]
 }
 skipped(q,state=this.s){
  const mode=this.overall(q,state)
  if(mode!=null)return mode
  return (!q.conflict?state.skip[q.key]:null)??(q.sectionKey?state.sections[q.sectionKey]:false)??false
 }
 valid(row){
  const current=this.idx.get(row.path)
  return !this.dead&&current?.def&&current.rev===row.rev&&
    current.entries.some(r=>r.line===row.line&&r.key===row.key&&r.sectionKey===row.sectionKey)
 }
 setQuestion(q,skip){
  if(q.conflict||!this.valid(q)||this.overall(q)!=null)return
  if(skip==null)delete this.s.skip[q.key]
  else this.s.skip[q.key]=skip
  this.save()
 }
 setDocument(c,mode){
  if(!c||this.dead||!this.idx.get(c.path)?.def||c.rev!==this.idx.get(c.path).rev)return
  if(mode==null)delete this.s.documents[c.path]
  else this.s.documents[c.path]=mode
  this.save(true)
 }
 setSection(c,row,mode){
  const key=row.sectionKey
  if(!key||row.ambiguousSection||!this.valid(row)||this.s.documents[c.path]!=null)return
  delete this.s.legacySections[key]
  if(mode==null)delete this.s.sections[key]
  else this.s.sections[key]=mode
  this.save(true)
 }
 documentChoices(c){
  const t=localText(this)
  const mode=this.s.documents[c.path],out=[]
  if(mode!==false)out.push([t("本文全部纳入背诵","Include this entire note"),"list-checks",()=>this.setDocument(c,false)])
  if(mode!==true)out.push([t("本文全部免背","Skip this entire note"),"list-minus",()=>this.setDocument(c,true)])
  if(mode!=null)out.push([t("按小节和条目管理","Use section and question settings"),"list-tree",()=>this.setDocument(c,null)])
  return out
 }
 choices(c,row){
  const t=localText(this)
  if(!c||!row)return []
  const out=[]
  const section=row.level===2&&row.sectionKey
  if(!row.key&&!section)return out
  if(!c.def){
   if(c.blocked)return out
   if(c.qs.length){
    for(const deck of this.s.decks)out.push([t("将本章加入","Add note to ")+deck.name,"book-open",()=>this.toggleFile(c.path,deck.id)])
    out.push([t("新建背诵组","New review group"),"plus",()=>this.editGroup(null,c)])
   }
   return out
  }
  if(this.s.documents[c.path]!=null)return this.documentChoices(c)
  if(section&&!row.ambiguousSection){
   const mode=this.s.sections[section]
   if(mode!==false||this.s.legacySections[section])
    out.push([t("本节全部纳入背诵","Include this entire section"),"list-checks",()=>this.setSection(c,row,false)])
   if(mode!==true||this.s.legacySections[section])
    out.push([t("本节全部免背","Skip this entire section"),"list-minus",()=>this.setSection(c,row,true)])
   if(mode!=null)out.push([t("按条目管理","Use question settings"),"list-tree",()=>this.setSection(c,row,null)])
  }
  if(row.key&&!row.conflict){
   if(this.overall(row)==null){
    const off=this.skipped(row)
    out.push([off?t("纳入此题","Include this question"):t("免背此题","Skip this question"),off?"circle-plus":"circle-minus",()=>this.setQuestion(row,!off)])
   }else if(!section){
    const parent=c.entries.find(r=>r.line===row.sectionLine)
    if(parent)out.push([t("本节按条目管理","Use question settings for this section"),"list-tree",()=>this.setSection(c,parent,null)])
   }
  }
  return out
 }
 addChoices(menu,items){
  for(const [label,icon,action] of items)
   menu.addItem(it=>it.setTitle(label).setIcon(icon).onClick(action))
 }
 reviewDocuments(){
  const docs=new Set([this.bar.ownerDocument])
  this.app.workspace.iterateAllLeaves?.(leaf=>{
   const doc=leaf.view?.containerEl?.ownerDocument
   if(doc)docs.add(doc)
  })
  return docs
 }
 registerChoices(w){
  this.targets=new WeakMap()
  this.sourceLines=new WeakMap()
  this.registerMarkdownPostProcessor?.((el,ctx)=>{
   const section=ctx.getSectionInfo(el)
   if(!section)return
   let rev
   if(typeof section.text==="string"){
    const indexed=this.idx.get(ctx.sourcePath)?.rev
    const normalized=revision(section.text)
    rev=indexed===normalized?indexed:normalized
   }
   for(const h of el.querySelectorAll("h1,h2,h3,h4,h5,h6,p")){
    this.sourceLines.set(h,{line:section.lineStart,rev,path:ctx.sourcePath,
     locate:()=>ctx.getSectionInfo(el)})
   }
  })
  this.registerEvent(w.on("editor-menu",(menu,editor,info)=>{
   if(editor.getSelection())return
   const c=this.idx.get(info?.file?.path||w.getActiveFile()?.path)
   if(!c||(editor.getValue&&revision(editor.getValue())!==c.rev))return
   const line=editor.getCursor().line
   this.addChoices(menu,this.choices(c,c.entries.find(r=>r.line===line)))
  }))
  if(!Menu)return
  const onContext=e=>{
   const t=e.target
   if(!t?.closest||t.closest("a,button,code,input,textarea")||t.ownerDocument.getSelection()?.toString())return
   const node=t.closest("h1,h2,h3,h4,h5,h6,.xr-qline")
   const rec=this.targets.get(node)
   if(!rec)return
   const options=this.choices(rec.c,rec.row)
   if(!options.length)return
   e.preventDefault();e.stopPropagation()
   const menu=new Menu()
   this.addChoices(menu,options)
   menu.showAtMouseEvent(e)
  }
  const main=this.bar.ownerDocument
  this.registerDomEvent(main,"contextmenu",onContext,true)
  // Popouts have a separate document. Release each listener with its window.
  const windows=new WeakMap()
  const attach=win=>{
   if(!win||win===main.defaultView||windows.has(win))return
   const scope=this.addChild(new Component())
   scope.registerDomEvent(win.document,"contextmenu",onContext,true)
   windows.set(win,scope)
  }
  this.registerEvent(w.on("window-open",(_,win)=>attach(win)))
  this.registerEvent(w.on("window-close",(_,win)=>{
   const scope=windows.get(win)
   if(scope){this.removeChild(scope);windows.delete(win)}
  }))
  // Restored popouts can appear while the workspace layout is loading.
  w.onLayoutReady(()=>{
   if(!this.dead)for(const doc of this.reviewDocuments())attach(doc.defaultView)
  })
 }
 assign(path,folder,i){
  const key=folder?(path.endsWith("/")?path:path+"/"):path
  const map=folder?this.s.folders:this.s.groups
  if(i==null)delete map[key];else map[key]=i
  this.save(true)
 }
 // Archived, unmatched records follow their note through moves and deletions.
 remapRecords(remap){
  let changed=false
  for(const [field,map] of this.recordMaps()){
   const literal=field==="groups"||field==="folders"||field==="documents"
   for(const [key,value] of Object.entries(map)){
    const to=literal?remap(key):mapRecordPath(key,remap)
    if(key===to)continue
    delete map[key]
    if(to!==null)map[to]=value
    changed=true
   }
  }
  if(Array.isArray(this.s.unmatched))this.s.unmatched=this.s.unmatched.filter(row=>{
   if(!Array.isArray(row)||!["marks","skip","sections"].includes(row[0]))return true
   const to=mapRecordPath(row[1],remap)
   if(row[1]===to)return true
   changed=true
   if(to===null)return false
   row[1]=to
   return true
  })
  return changed
 }
 *recordMaps(){
  for(const field of ["groups","folders","documents","marks","skip","sections","legacySections"]){
   yield [field,this.s[field]||{}]
   const removed=this.s.pendingRules?.removed?.[field]
   if(removed)yield [field,removed]
  }
 }
 forget(path){
  const inside=p=>typeof p==="string"&&(p===path||p.startsWith(path+"/"))
  for(const p of [...this.raw.keys()])if(inside(p)){this.raw.delete(p);this.idx.delete(p)}
  return this.remapRecords(p=>inside(p)?null:p)
 }
 rename(old,next){
  if(!old||!next||old===next)return
  ++this.seq
  const remap=p=>typeof p==="string"&&(p===old||p.startsWith(old+"/"))?next+p.slice(old.length):p
  // A folder rename also fires a child event for each moved file.
  // Only retire destination records for sources that are still present.
  let changed=false
  const paths=[...this.raw.keys()].filter(p=>remap(p)!==p)
  for(const p of paths)if(!this.raw.has(remap(p)))changed=this.forget(remap(p))||changed
  for(const [p,rec] of [...this.raw]){
   if(remap(p)===p)continue
   this.raw.delete(p);this.raw.set(remap(p),rec)
  }
  changed=this.remapRecords(remap)||changed
  if(changed)this.save(true);else this.reindex()
 }
 refresh(){
  const win=this.bar.ownerDocument?.defaultView
  if(!win||this.dead)return
  win.clearTimeout(this.wait)
  this.wait=win.setTimeout(()=>this.loadNotes(),150)
 }
 index(f,list,old){
  const c=analyse(f,list,this.s,old)
  // A duplicate resolved by editing the note must not acquire an old checkmark on undo.
  if(!list.pending&&this.s.pendingRules){
   const prefix="["+JSON.stringify(f.path)+',"q",'
   for(const records of Object.values(this.s.pendingRules.removed)){
    for(const key of Object.keys(records)){
     if(key.startsWith(prefix)&&!c.entries.some(r=>r.base===key&&r.conflict)){
      delete records[key]
      c.dirty=true
     }
    }
   }
  }
  if(!list.length)this.idx.delete(f.path)
  else this.idx.set(f.path,c)
  return c.dirty
 }
 stamp(f){return f.stat?f.stat.mtime+":"+f.stat.size:null}
 async loadNotes(){
  if(this.dead)return
  const seq=++this.seq,cache=this.app.metadataCache,v=this.app.vault,files=v.getMarkdownFiles()
  const live=new Set(files.map(f=>f.path))
  let lost=false
  for(const path of [...this.raw.keys()])if(!live.has(path))lost=this.forget(path)||lost
  if(lost)this.persist()
  for(let i=0;i<files.length;i+=12){
   if(this.dead||this.seq!==seq)return
   await Promise.all(files.slice(i,i+12).map(async f=>{
    const path=f.path,stamp=this.stamp(f),cached=this.raw.get(path)
    const meta=cache?.getFileCache(f)
    if(cached&&cached.stamp===stamp&&(!cached.list.pending||!meta?.sections))return
    try{
     const text=await v.cachedRead(f)
     if(!this.dead&&this.seq===seq&&path===f.path&&stamp===this.stamp(f)&&this.raw.get(path)===cached){
      const current=cache?.getFileCache(f)
      const list=headers(text,current,this.s.options)
      list.pending=!!cache?.getFileCache&&!current?.sections
      this.raw.set(path,{stamp,list})
     }
    }catch(e){if(v.getAbstractFileByPath?.(path))console.error("背诵索引读取失败",path,e)}
   }))
  }
  if(this.dead||this.seq!==seq)return
  this.indexed=true
  this.reindex()
 }
 reindex(){
  this.idx.clear()
  let dirty=false
  const old=legacyByFile(this.s)
  for(const [path,x] of this.raw){
   x.list=rematch(x.list,this.s.options)
   dirty=this.index({path},x.list,old)||dirty
  }
  if(dirty)this.persist()
  this.invalidate()
 }
 invalidate(){
  if(this.dead)return
  this.items=[...this.idx.values()].filter(c=>c.qs.length)
  this.version++
  this.paint()
  this.redraw?.()
 }
 group(c){return c.def}
 mark(q){return q.conflict?0:(this.s.marks[q.key]??0)}
 schedule(){
  if(!this.dead&&!this.frame)this.frame=this.bar.ownerDocument?.defaultView?.requestAnimationFrame?.(()=>{
   this.frame=null
   this.paint()
  })
 }
 stats(cs){
  const qs=cs.flatMap(c=>c.qs).filter(q=>!this.skipped(q))
  const rounds=[1,2,3].map(i=>qs.filter(q=>this.mark(q)>=i).length)
  return {n:qs.length,d:rounds[0],rounds}
 }
 // Stage matching and any conflict cleanup together. Never publish a draft
 // to the live index or to a later check-in if writing the settings fails.
 savePreferences(patch,reindex=false,review=null){
  const version=this.version
  const write=this.queue.then(async()=>{
   if(this.dead||version!==this.version)throw Error("Review state changed")
   // A partial scan cannot predict collisions or retain the records needed for undo.
   if(patch.matching){
    const files=this.app.vault.getMarkdownFiles()
    const incomplete=files.some(file=>{
     const cached=this.raw.get(file.path)
     if(!cached||cached.stamp!==this.stamp(file))return true
     return cached.list.pending&&rematch(cached.list,{...this.s.options,...patch}).length>0
    })
    if(incomplete)throw Object.assign(Error("Index pending"),{code:"INDEX_PENDING"})
   }
   const draft=JSON.parse(JSON.stringify(this.s))
   const prior=this.s.pendingRules
   if(review==="start"&&prior)throw Error("Unresolved rule change")
   if(review==="keep"||review==="restore"){
    if(!prior)throw Error("No pending rule change")
    if(review==="restore")this.restoreDisplaced(draft)
    delete draft.pendingRules
   }
   Object.assign(draft.options,patch)
   if(reindex){
    const old=legacyByFile(draft)
    let count=0
    for(const [path,x] of this.raw){
     const note=analyse({path},x.list,draft,old)
     if(note.def)for(const q of note.qs)if(!this.skipped(q,draft))count++
    }
    if(review==="start"){
     const before=matchingRules(this.s.options)
     const removed={marks:{},skip:{}}
     for(const field of ["marks","skip"]){
      for(const [key,value] of Object.entries(this.s[field])){
       if(!Object.hasOwn(draft[field],key)&&key.startsWith("["))removed[field][key]=value
      }
     }
     const from=this.stats(this.items.filter(c=>c.def)).n
     draft.pendingRules={before,from,to:count,removed}
    }
   }
   await this.saveData(draft)
   if(this.dead)return
   if(version!==this.version){
    // A vault event arrived during the write. Preserve the newer state.
    this.persist()
    throw Error("Review state changed")
   }
   this.error=false
   Object.assign(this.s.options,patch)
   if(review==="start")this.s.pendingRules=draft.pendingRules
   else if(review)delete this.s.pendingRules
   if(reindex){
    for(const field of ["marks","skip","sections","legacySections","unmatched"]){
     if(field in draft)this.s[field]=draft[field]
    }
    this.reindex()
   }else this.invalidate()
  })
  // Keep later vault writes running even if this dialog reports a failure.
  this.queue=write.catch(()=>{})
  return write
 }
 save(reindex=false){
  this.error=false
  if(reindex)this.reindex()
  else this.invalidate()
  this.persist()
 }
 persist(){
  if(!this.queue||!this.saveData)return
  const copy=JSON.parse(JSON.stringify(this.s))
  this.queue=this.queue.then(()=>this.saveData(copy)).catch(()=>{this.error=true;this.paint()})
 }
 activeItem(){
  const c=this.idx.get(this.app.workspace.getActiveFile()?.path)
  return c?.qs.length&&!c.blocked?c:null
 }
 showGroup(mode,deck,seed){
  this.dialog?.close()
  this.dialog=new GroupDialog(this,mode,deck,seed)
  this.dialog.open()
 }
 quickGroup(){this.showGroup("pick",null,this.activeItem())}
 editGroup(deck=null,seed=null){this.showGroup("edit",deck,seed)}
 async randomReview(groupId=null){
  if(this.dead||this.jumping)return
  const t=localText(this)
  const tell=(zh,en)=>{if(!this.dead&&Notice)new Notice(t(zh,en))}
  const wait=()=>tell("正在整理题目，请稍后再试。","Questions are still being indexed. Try again in a moment.")
  if(!this.indexed)return wait()
  const {question:q,pending,conflicts,completed}=pickReview(this,groupId)
  if(!q){
   if(pending)return wait()
   if(conflicts)return tell("剩下的题目有重名，请先修改重复的题干。","Only duplicate questions remain. Give them distinct titles first.")
   if(completed)return tell("这个范围里的题都已背完三遍。","All questions in this selection have three checkmarks.")
   return tell("没有可抽的题。请检查背诵组和免背设置。","No questions to draw. Check your groups and skipped questions.")
  }
  this.jumping=true
  try{
   const {workspace:w,vault}=this.app
   const active=w.getMostRecentLeaf(),origin=active?.view.file
   const file=vault.getAbstractFileByPath(q.path)
   const current=()=>this.valid(q)&&!this.raw.get(q.path)?.list.pending&&
    file?.path===q.path&&vault.getAbstractFileByPath(q.path)===file&&
    (groupId==null||this.idx.get(q.path).members.includes(groupId))&&!this.skipped(q)&&this.mark(q)<3
   // Don't send a recently edited note to an obsolete line or create a missing file.
   if(!current()||revision(await vault.cachedRead(file))!==q.rev||!current()){
    if(!this.dead)this.refresh()
    return wait()
   }
   // Don't take over a different tab the user switched to during the read.
   if(active!==w.getMostRecentLeaf()||active?.view.file!==origin)return
   const matches=l=>l.view.file===file||(l.isDeferred&&l.getViewState().state?.file===file.path)
   const open=origin===file&&active.view.getViewType()==="markdown"?active:w.getLeavesOfType("markdown").find(matches)
   const leaf=open||w.getLeaf(false)
   if(open){
    // A restored background tab can have its file path but no Markdown view yet.
    if(leaf.isDeferred){
     await leaf.loadIfDeferred()
     if(!current()||active!==w.getMostRecentLeaf()||active?.view.file!==origin)return
    }
    await w.revealLeaf(leaf)
   }else{
    const {mode,source}=active?.getViewState().state||{}
    await leaf.openFile(file,{active:true,...(mode==="preview"||mode==="source"?{state:{mode,source}}:{})})
   }
   const view=leaf.view
   if(!current()||view.file!==file||revision(view.getViewData())!==q.rev)return wait()
   w.setActiveLeaf(leaf,{focus:true})
   view.setEphemeralState({line:q.line,focus:true})
   if(view.getMode()==="source"){
    const at={line:q.line,ch:0}
    view.editor.setCursor(at)
    view.editor.scrollIntoView({from:at,to:at},true)
   }
   this.lastReviewKey=q.key
   this.showReviewTarget(leaf,q)
   return q
  }catch{
   tell("没能打开这道题，请检查笔记是否仍在库中。","Couldn’t open this question. Check that the note is still available.")
  }finally{this.jumping=false}
 }
 showReviewTarget(leaf,q){
  this.cancelTarget?.()
  const root=leaf.view.contentEl
  if(!root||leaf.view.getMode()==="source"&&leaf.getViewState().state?.source)return
  // Reading view lazily renders sections. Use the indexed line, not the first
  // heading with matching text. A paragraph can contain several Q: prompts.
  const win=root.ownerDocument.defaultView
  let timer,frame,target
  const cancel=()=>{
   win.clearTimeout(timer)
   win.cancelAnimationFrame(frame)
   target?.classList.remove("xr-jump-target")
   this.cancelTarget=null
  }
  this.cancelTarget=cancel
  timer=win.setTimeout(cancel,1800)
  const find=()=>{
   if(this.dead||this.idx.get(q.path)?.rev!==q.rev||leaf.view.file?.path!==q.path||
      this.app.workspace.getMostRecentLeaf()!==leaf)return cancel()
   const reading=leaf.view.getMode()==="preview"
   const selector=reading?".markdown-preview-view .xr-question":".markdown-source-view .cm-active.xr-question"
   target=Array.from(root.querySelectorAll(selector)).find(node=>{
    if(!node.getClientRects().length)return false
    if(!reading)return leaf.view.editor.getCursor().line===q.line
    const row=this.targets.get(node)?.row
    return row?.key===q.key&&row.line===q.line&&row.rev===q.rev
   })
   if(!target){frame=win.requestAnimationFrame(find);return}
   if(reading)target.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"})
   target.classList.add("xr-jump-target")
  }
  frame=win.requestAnimationFrame(find)
 }
 async openSpaceDemo(){
  const {vault,workspace}=this.app
  const {name,text}=spaceExample(this.guideLang)
  // Reuse an untouched example. Leave namesakes and edited copies alone.
  let file
  for(let n=1;;n++){
   const path=name+(n===1?"":" "+n)+".md"
   file=vault.getAbstractFileByPath(path)
   if(!file){file=await vault.create(path,text);break}
   if(file.extension==="md"&&revision(await vault.cachedRead(file)).trimEnd()===text.trimEnd())break
  }
  const open=workspace.getLeavesOfType("markdown").find(leaf=>leaf.view.file===file)
  if(open){
   await workspace.revealLeaf(open)
   // Revealing a tab alone can leave the previously active note as the command target.
   workspace.setActiveLeaf?.(open,{focus:true})
  }else await workspace.getLeaf("tab").openFile(file,{active:true,state:{mode:"preview"}})
  return file
 }
 showRuleBanner(action=null){
  const pending=this.s.pendingRules
  if(this.dead||!pending)return
  const t=localText(this),before=pending.before,current=matchingRules(this.s.options)
  const banner=this.ruleBanner??=el(this.bar.ownerDocument.body,"xr-rule-banner",null,"section")
  banner.replaceChildren()
  banner.lang=this.guideLang
  banner.setAttribute("aria-label",t("题目识别规则","Question matching"))
  const body=el(banner,"xr-rule-body")
  body.setAttribute("aria-live","polite")
  body.setAttribute("aria-atomic","true")
  const title=el(body,"",null,"strong")
  const detail=el(body,"xr-rule-detail")
  const buttons=el(banner,"xr-rule-actions")
  const total=pending.from+" → "+pending.to
  if(!action){
   title.textContent=t("是否保留新的题目识别规则？","Keep the new question matching rules?")
   const changes=[]
   for(const [a,b,label] of [[before,current,t("新增 ","Added ")],[current,before,t("移除 ","Removed ")]]){
    const diff=[...b.levels.filter(n=>!a.levels.includes(n)).map(n=>"H"+n),...b.prefixes.filter(x=>!a.prefixes.includes(x))]
    if(diff.length)changes.push(label+diff.join(t("、",", ")))
   }
   detail.textContent=[t("应背题数 ","Questions to review ")+total,...changes].join(" · ")
   detail.title=detail.textContent
   keyboardButton(buttons,"xr-rule-restore",t("恢复原规则","Restore previous rules"),()=>this.showRuleBanner("restore"))
   keyboardButton(buttons,"xr-rule-keep mod-cta",t("保留","Keep"),()=>this.showRuleBanner("keep"))
   const dismiss=keyboardButton(buttons,"xr-rule-dismiss","×",()=>this.showRuleBanner("dismiss"))
   dismiss.title=t("保留新规则并关闭提示","Keep the new rules and dismiss this message")
   dismiss.setAttribute("aria-label",dismiss.title)
   return
  }
  const restore=action==="restore",dismiss=action==="dismiss"
  const lost=Object.keys(pending.removed.marks).length+Object.keys(pending.removed.skip).length
  if(restore){
   title.textContent=t("恢复上一次的识别规则？","Restore the previous matching rules?")
   const preview=this.previewMatching(before,{},true)
   detail.textContent=t("恢复后应背 "+preview.total+" 题。其他设置保持不变。","You’ll have "+preview.total+" questions to review. Your other settings will stay the same.")
   if(preview.newConflicts)detail.textContent+=t("其中 "+preview.newConflicts+" 道题会重名，相关打卡和单题免背记录将被清除。"," This will clear reviews and individual exclusions for "+preview.newConflicts+" conflicting questions.")
  }else{
   title.textContent=dismiss?t("保留新规则并关闭提示？","Keep the new rules and close this message?"):t("确认保留新的识别规则？","Keep these matching rules?")
   detail.textContent=lost?t("确认后，因重名移除的 "+lost+" 条打卡或免背记录将无法恢复。","The "+lost+" review or exclusion records removed because of duplicate questions will be permanently deleted."):
    t("新规则已保存。确认后，将无法从这里恢复上一次的规则。","Your new rules are saved. Once you confirm, this option to restore your previous rules will go away.")
  }
  const back=keyboardButton(buttons,"xr-rule-back",t("返回","Back"),()=>{
   this.showRuleBanner()
   banner.querySelector(".xr-rule-"+action)?.focus()
  })
  const label=restore?t("确认恢复","Restore rules"):dismiss?t("保留并关闭","Keep and close"):t("确认保留","Keep rules")
  const version=this.version
  const confirm=keyboardButton(buttons,"xr-rule-confirm mod-cta",label,async()=>{
   if(this.s.pendingRules!==pending||confirm.disabled)return
   if(restore&&version!==this.version){
    this.showRuleBanner(action)
    el(banner.querySelector(".xr-rule-body"),"xr-rule-detail",t("笔记或进度有更新，请核对后再次确认。","Your notes or progress changed. Check the updated count and confirm again."))
    return
   }
   confirm.disabled=back.disabled=true
   try{
    await this.savePreferences(restore?{matching:before}:{},restore,restore?"restore":"keep")
    banner.remove()
    this.ruleBanner=null
    this.settingsTab?.refreshRules()
   }catch(error){
    if(!this.dead&&this.s.pendingRules){
     this.showRuleBanner(action)
     el(banner.querySelector(".xr-rule-body"),"xr-pref-error",error?.code==="INDEX_PENDING"?indexPendingMessage(this):
      t("未能完成操作，请检查当前状态后重试。","Couldn’t complete that change. Check the current rules and try again."))
    }
   }
  })
  back.focus({preventScroll:true})
 }
 async openPreferences(){
  const setting=this.app.setting
  try{
   if(this.settingsTab&&typeof setting?.open==="function"&&typeof setting.openTabById==="function"){
    await setting.open()
    await setting.openTabById(this.manifest.id)
    return
   }
  }catch{/* The plugin tab remains accessible from Obsidian settings. */}
  const name=this.manifest.name
  if(Notice)new Notice(localText(this)("请在 Obsidian 设置中选择「"+name+"」。","Open Obsidian Settings and select "+name+" under Community plugins."))
 }
 async showSpaceDemo(){
  if(this.openingDemo)return
  this.openingDemo=true
  try{
   return await this.openSpaceDemo()
  }catch{
   if(Notice)new Notice(localText(this)("无法打开太空示例，请检查当前库是否可写。","Couldn’t open the Space example. Check that you can create notes in this vault."))
  }finally{this.openingDemo=false}
 }
 registerGroups(){
  if(!this.addCommand)return
  for(const {id,name,en,keys,run} of guideCommands){
   const command={id,name:name+" / "+en,callback:()=>run(this)}
   if(keys)command.hotkeys=keys.map(k=>({...k,modifiers:[...k.modifiers]}))
   this.addCommand(command)
  }
  this.groupCommands=new Map()
  this.refreshCommands()
 }
 refreshCommands(){
  if(!this.groupCommands)return
  for(const [id,name] of this.groupCommands){
   if(this.s.decks.some(g=>g.id===id&&g.name===name))continue
   this.removeCommand("toggle-group-"+id)
   this.groupCommands.delete(id)
  }
  for(const {id,name} of this.s.decks){
   if(this.groupCommands.has(id))continue
   this.groupCommands.set(id,name)
   this.addCommand({id:"toggle-group-"+id,name:localText(this)("将当前章加入或移出「"+name+"」","Toggle this note in "+name),checkCallback:checking=>{
    const c=this.activeItem()
    if(!c)return false
    if(!checking)this.toggleFile(c.path,id)
    return true
   }})
  }
 }
 toggleFile(path,id){
  const c=this.idx.get(path)
  if(!c?.qs.length||c.blocked||!this.s.decks.some(g=>g.id===id))return
  const ids=new Set(c.members)
  if(ids.has(id))ids.delete(id);else ids.add(id)
  this.assign(path,false,compact([...ids]))
 }
 commitGroup(deck,name,notes,selected){
  if(!deck){
   deck={id:this.s.nextDeck++,name}
   this.s.decks.push(deck)
  }else deck.name=name
  for(const note of notes){
   const c=this.idx.get(note.path)
   if(!c||c.blocked||c.members.includes(deck.id)===selected.has(c.path))continue
   const ids=new Set(c.members)
   if(selected.has(c.path))ids.add(deck.id);else ids.delete(deck.id)
   this.s.groups[c.path]=compact([...ids])
  }
  this.refreshCommands()
  this.save(true)
 }
 // Marks belong to a note, not a deck. Include inactive formats and old
 // imports, but never infer ownership from a title or a path prefix.
 groupProgress(id){
  const paths=new Map(),ignored=splitList(this.s.options.omitFiles).map(s=>s.toLowerCase())
  const belongs=key=>{
   if(typeof key!=="string")return false
   let tuple
   try{
    tuple=JSON.parse(key.replace(/^~/,""))
    if(key.startsWith("~")&&tuple.length===2)tuple=JSON.parse(tuple[0])
   }catch{return false}
   if(!Array.isArray(tuple)||typeof tuple[0]!=="string")return false
   const ordinal=tuple.length===3&&Number.isInteger(tuple[2])
   if(!ordinal&&!(tuple[1]==="q"&&(tuple.length===4||tuple.length===5)))return false
   const [path]=tuple
   if(!paths.has(path)){
    const note=this.idx.get(path)
    // A disabled heading level can remove the note from the question index.
    const parts=path.split("/"),name=parts.pop().toLowerCase()
    const known=(this.raw.has(path)||this.s.groups[path]!=null)&&!ignored.some(x=>name.includes(x))
    const ids=note?.members??(known?groupIds(this.s.groups[path]??this.folderGroups(parts.join("/"))):[])
    paths.set(path,ids.length===1&&ids[0]===id)
   }
   return paths.get(path)
  }
  const pending=this.s.pendingRules?.removed?.marks||{}
  const keys=[...new Set([...Object.keys(this.s.marks),...Object.keys(pending)])].filter(belongs)
  const unmatched=new Set()
  if(Array.isArray(this.s.unmatched))this.s.unmatched.forEach((row,i)=>{
   if(row?.[0]==="marks"&&belongs(row[1]))unmatched.add(i)
  })
  return {keys,unmatched}
 }
 deleteGroup(id,clear=false,version=this.version){
  const write=this.queue.then(async()=>{
   if(this.dead||this.version!==version||!this.s.decks.some(g=>g.id===id))throw Error("Review group changed")
   const draft=JSON.parse(JSON.stringify(this.s))
   if(clear){
    const {keys,unmatched}=this.groupProgress(id)
    for(const key of keys){
     delete draft.marks[key]
     if(draft.pendingRules)delete draft.pendingRules.removed.marks[key]
    }
    if(unmatched.size)draft.unmatched=draft.unmatched.filter((r,i)=>!unmatched.has(i))
   }
   draft.decks=draft.decks.filter(g=>g.id!==id)
   for(const map of [draft.groups,draft.folders]){
    for(const [key,value] of Object.entries(map)){
     const ids=groupIds(value)
     if(ids.includes(id))map[key]=compact(ids.filter(g=>g!==id))
    }
   }
   if(draft.options.autoGroup===id)draft.options.autoGroup=0
   // Publish only after the write succeeds. Don't overwrite an intervening edit.
   await this.saveData(draft)
   if(this.dead)return
   if(this.version!==version){
    this.persist()
    throw Error("Review group changed")
   }
   this.error=false
   for(const key of ["decks","groups","folders","marks","unmatched","pendingRules"])if(key in draft)this.s[key]=draft[key]
   this.s.options.autoGroup=draft.options.autoGroup
   this.refreshCommands()
   this.reindex()
   if(this.ruleBanner&&this.s.pendingRules)this.showRuleBanner()
  })
  this.queue=write.catch(()=>{})
  return write
 }
 folderGroups(path){
  const parts=path.split("/").filter(Boolean)
  while(true){
   const v=this.s.folders[parts.join("/")+"/"]
   if(v!=null)return groupIds(v)
   if(!parts.length)return groupIds(this.s.options.autoGroup)
   parts.pop()
  }
 }
 fileMenu(item,file){
  const t=localText(this)
  const folder=file.extension!=="md",path=file.path
  const c=this.idx.get(path)
  if(!folder&&(!c?.qs.length||c.blocked))return
  item.setTitle(t("背诵分组","Review groups")).setIcon("book-open-check")
  const sub=item.setSubmenu?.()
  if(!sub){item.onClick(()=>this.showGroup("pick",null,c));return}
  const ids=folder?this.folderGroups(path):c.members
  for(const deck of this.s.decks){
   const on=ids.includes(deck.id)
   sub.addItem(it=>{
    it.setTitle(deck.name).onClick(()=>{
     if(!folder)return this.toggleFile(path,deck.id)
     this.assign(path,true,compact(on?ids.filter(id=>id!==deck.id):[...ids,deck.id]))
    })
    it.setChecked?.(on)
   })
  }
  if(!folder&&c.def){
   sub.addSeparator?.()
   this.addChoices(sub,this.documentChoices(c))
  }
  if(!folder)sub.addItem(it=>it.setTitle(t("新建背诵组","New review group")).setIcon("plus").onClick(()=>this.editGroup(null,c)))
  sub.addSeparator?.()
  sub.addItem(it=>it.setTitle(t("忽略","Ignore")).onClick(()=>this.assign(path,folder,0)))
  sub.addItem(it=>it.setTitle(t("跟随默认设置","Use default group")).onClick(()=>this.assign(path,folder,null)))
 }
 panels(p){
  const head=el(p,"xr-group-head")
  const zh=this.guideLang==="zh"
  el(head,"",zh?"背诵组":"Review groups","span")
  settingsEntry(this,head)
  keyboardButton(head,"xr-new",zh?"＋ 新建组":"＋ New group",()=>this.editGroup())
  const list=el(p,"xr-decks")
  for(const deck of this.s.decks)this.panel(list,deck)
 }
 panel(p,deck){
  const cs=this.items.filter(c=>c.members.includes(deck.id))
  const {n,d,rounds}=this.stats(cs)
  const pair=el(p,"xr-deck-pair")
  const box=keyboardButton(pair,"xr-block","",()=>this.editGroup(deck))
  const zh=this.guideLang==="zh"
  box.title=zh?"管理「"+deck.name+"」 · "+cs.length+" 章 · 剩 "+(n-d)+" 题":
   "Manage "+deck.name+" · "+cs.length+" notes · "+(n-d)+" left"
  box.setAttribute("aria-label",box.title)
  const row=el(box,"xr-row",null,"span")
  el(row,"xr-title",deck.name,"span")
  el(row,"xr-count",d+" / "+n+"　"+(n?Math.round(d/n*100):0)+"%","span")
  el(row,"xr-manage",zh?"管理":"Manage","span")
  const shuffle=keyboardButton(pair,"xr-shuffle","⇄",()=>this.randomReview(deck.id))
  shuffle.title=zh?"在「"+deck.name+"」中随机跳题":"Jump to a random question in "+deck.name
  shuffle.setAttribute("aria-label",shuffle.title)
  if(setIcon){shuffle.textContent="";setIcon(shuffle,"shuffle");if(!shuffle.firstChild)shuffle.textContent="⇄"}
  const track=el(box,"xr-track",null,"span")
  styleChecks(track,this.s.options.appearance)
  rounds.forEach((a,j)=>{
   const fill=el(track,"xr-fill",null,"span")
   fill.style.width=(n?100*a/n:0)+"%"
   fill.style.background=colors[j]
   if(j>0&&a>0&&a<rounds[j-1])fill.classList.add("xr-edge")
  })
 }
 countSection(c,h){
  const qs=c.qs.filter(q=>q.sectionLine===h.line)
  if(!qs.length)return ""
  const {n,d}=this.stats([{qs}])
  return d+"/"+n
 }
 goToPeer(q,box,editor){
  if(!q.conflict||!this.valid(q))return
  const line=q.peer
  if(editor){
   if(revision(editor.state.doc.toString())!==q.rev)return
   editor.dispatch({selection:{anchor:editor.state.doc.line(line+1).from},scrollIntoView:true})
   editor.focus();return
  }
  const leaf=this.app.workspace.getLeavesOfType("markdown").find(l=>
    l.view.file?.path===q.path&&l.view.contentEl.contains(box))
  if(!leaf)return
  if(leaf.view.setEphemeralState)leaf.view.setEphemeralState({line,focus:false})
  else leaf.setEphemeralState?.({line,focus:false})
 }
 controls(p,q,editor){
  const t=localText(this)
  if(q.conflict){
   const warning=btn(p,"⚠",t("题目重复，请检查","Duplicate question. Click to find the other copy."),()=>this.goToPeer(q,p,editor))
   warning.className="xr-conflict"
   if(setIcon&&warning.nodeType)setIcon(warning,"triangle-alert")
   return
  }
  const overall=this.overall(q)
  if(overall===true)return
  const wrap=el(p,"xr-ctrl",null,"span"),k=this.mark(q),off=this.skipped(q)
  styleChecks(wrap,this.s.options.appearance)
  if(!off)colors.forEach((color,j)=>{
   const b=btn(wrap,k>j?"✓":"",k===j+1?t("撤销第 "+k+" 次","Undo review "+k):t("记为 "+(j+1)+" 次","Mark review "+(j+1)),()=>{
    if(!this.valid(q)||this.skipped(q)||this.mark(q)!==k)return
    this.s.marks[q.key]=nextRound(k,j+1);this.save()
   })
   b.style.setProperty("--xr-color",color);b.setAttribute("aria-pressed",String(k>j))
  })
  if(overall==null)btn(wrap,off?t("恢复","Restore"):"−",off?t("恢复此题","Include this question"):t("免背此题","Skip this question"),()=>{this.setQuestion(q,!off)}).classList.add("xr-skip")
 }
 paint(){
  const t=localText(this)
  if(this.dead)return
  this.obs.disconnect()
  const w=this.app.workspace
  const watch=new Set()
  const sync=(p,cls,key,fn,before)=>{
   let node=p.querySelector(":scope > ."+cls)
   if(node?.xrKey===key)return
   node?.remove()
   if(key===null)return
   node=el(p,cls,null,cls==="xr-inline"||cls==="xr-section-count"?"span":"div");node.xrKey=key;if(before)p.insertBefore(node,before);fn(node)
  }
  const signature=this.version+"|"+this.guideLang+"|"
  for(const l of w.getLeavesOfType("file-explorer")){
   const root=l.view.containerEl;if(!root)continue
   const host=root.querySelector(".nav-files-container")?.parentElement||l.view.contentEl||root
   watch.add(root)
   const scroll=host.querySelector(".xr-decks")?.scrollTop||0
   sync(host,"xr-totals",signature,p=>{this.panels(p);p.querySelector(".xr-decks").scrollTop=scroll})
   for(const f of root.querySelectorAll(".nav-file-title[data-path]")){
    const c=this.idx.get(f.dataset.path),g=c?.qs.length&&this.group(c)
    f.classList.toggle("xr-muted",!!c?.qs.length&&!g)
    sync(f,"xr-badge",g?signature+c.id:null,p=>{
     const {n,d}=this.stats([c]);p.textContent=d+"/"+n;p.title=t("已背 "+d+" · 剩余 "+(n-d),d+" done · "+(n-d)+" left")
     if(n&&n===d)p.classList.add("xr-full")
    })
   }
  }
  const current=w.getActiveFile()?.path
  const {prefixes}=matchingRules(this.s.options)
  const prefixKey=JSON.stringify(prefixes)
  let status=""
  for(const leaf of w.getLeavesOfType("markdown")){
   const view=leaf.view,root=view.contentEl;if(!root)continue
   const c=this.idx.get(view.file?.path),g=c?.def,reading=view.getMode()==="preview"
   root.classList.toggle("xr-study",!!c?.qs.length)
   watch.add(root)
   if(c&&g&&c.qs.length&&c.path===current){const {n,d}=this.stats([c]);status=t("本章  "+d+" / "+n+"　剩 "+(n-d)+" 题",d+" / "+n+" · "+(n-d)+" left")}
   if(!reading)continue
   if(root.xrPrefixKey!==prefixKey){
    for(const node of root.querySelectorAll(".markdown-preview-view .xr-qline")){
     node.querySelector(":scope > .xr-inline")?.remove()
     this.targets.delete(node)
     node.replaceWith(...node.childNodes)
    }
    root.xrPrefixKey=prefixKey
   }
   if(c?.qs.some(q=>!q.level))wrapPrompts(root,this.sourceLines,prefixes,c)
   const seen=new Map(),groups=new Map(),rendered=[]
   for(const h of root.querySelectorAll(".markdown-preview-view :is(h1,h2,h3,h4,h5,h6,.xr-qline)")){
    if(h.closest(".internal-embed,.markdown-embed,blockquote,.callout"))continue
    let text=h.dataset.heading
    if(!text){
     const copy=h.cloneNode(true)
     copy.querySelectorAll(".xr-inline,.xr-section-count,.heading-collapse-indicator,.heading-copy-link").forEach(n=>n.remove())
     text=copy.textContent
    }
    const title=tidy(text),level=h.tagName==="SPAN"?0:Number(h.tagName[1]),match=level+" "+title
    rendered.push({h,match,level,title})
    groups.set(match,(groups.get(match)||0)+1)
   }
   for(const {h,match,level,title} of rendered){
    const pos=seen.get(match)||0
    seen.set(match,pos+1)
    let source=this.sourceLines.get(h)
    if(source&&c&&(source.rev!==c.rev||source.path!==c.path)){
     let live
     try{live=source.locate?.()}catch{live=null}
     if(live?.text!=null&&revision(live.text)===c.rev&&
        (source.path===c.path||view.previewMode?.renderer?.getSectionInfo?.(h))){
      source={...source,path:c.path,line:live.lineStart+(source.offset||0),rev:c.rev}
      this.sourceLines.set(h,source)
     }
    }
    const matches=c?.entries.filter(r=>r.title===title&&r.level===level)||[]
    const row=source?((!source.path||source.path===c?.path)&&(!source.rev||source.rev===c?.rev)
      ?matches.find(r=>r.line===source.line):null)
      :(matches.length===groups.get(match)?matches[pos]:null)
    if(row)this.targets.set(h,{c,row})
    else this.targets.delete(h)
    const q=row?.key?row:null
    if(level===2){
     const count=row&&g?this.countSection(c,row):""
     sync(h,"xr-section-count",count||null,p=>{p.textContent=count})
    }
    h.classList.toggle("xr-question",!!q)
    h.classList.toggle("xr-dim",!!(g&&q&&(this.mark(q)||this.skipped(q))))
    sync(h,"xr-inline",g&&q?JSON.stringify([q.key,q.line,signature,this.mark(q),this.skipped(q),this.overall(q)]):null,p=>this.controls(p,q))
   }
  }
  for(const leaf of w.getLeavesOfType("outline")){
   const root=leaf.view?.contentEl||leaf.view?.containerEl?.querySelector(".view-content")
   if(!root||root.classList.contains("markdown-view"))continue
   watch.add(root)
   const c=this.idx.get(leaf.view.file?.path||current)
   const titles=[...root.querySelectorAll(".tree-item-self")]
   const headings=c?.entries.filter(r=>r.level)||[]
   for(const [pos,node] of titles.entries()){
    const title=node.querySelector(".tree-item-inner")?.textContent
    const possible=headings.filter(x=>x.title===tidy(title))
    const h=possible.length===1?possible[0]:titles.length===headings.length?headings[pos]:null
    const count=c?.def&&h?.level===2&&tidy(title)===h.title?this.countSection(c,h):""
    sync(node,"xr-section-count",count||null,p=>{p.textContent=count})
   }
  }
  const text=this.error?t("进度未保存，请检查文件权限","Could not save progress. Check file permissions."):status
  const active=this.idx.get(current)
  sync(this.bar,"xr-foot",active&&(active.qs.length||active.manual)?signature+active.id+text:null,p=>{
   if(text||active.blocked)el(p,"",text||t("已忽略","Ignored"),"span")
   if(active.blocked)return
   const names=this.s.decks.filter(g=>active.members.includes(g.id)).map(g=>g.name)
   const button=keyboardButton(p,"xr-open",names.length?names[0]+(names.length>1?" +"+(names.length-1):"")+" ⌄":t("加入背诵组","Add to group"),()=>this.quickGroup())
   button.title=names.length?t("当前分组 · ","Groups · ")+names.join(t("、",", ")):t("选择背诵组","Choose a group")
   button.setAttribute("aria-label",button.title)
  })
  for(const r of watch)this.obs.observe(r,{childList:true,subtree:true})
 }
 onunload(){
  this.dialog?.close()
  this.ruleBanner?.remove()
  this.settingsTab?.hide()
  this.guideBlocks.clear()
  this.cancelTarget?.()
  this.dead=true
  const win=this.bar.ownerDocument?.defaultView
  win?.clearTimeout(this.wait)
  win?.cancelAnimationFrame?.(this.frame)
  this.obs.disconnect()
  for(const doc of this.reviewDocuments()){
   doc.querySelectorAll(".xr-inline,.xr-head,.xr-badge,.xr-section-count,.xr-totals").forEach(e=>e.remove())
   doc.querySelectorAll(".xr-qline").forEach(x=>x.replaceWith(...x.childNodes))
   doc.querySelectorAll(".xr-study").forEach(e=>e.classList.remove("xr-study"))
   doc.querySelectorAll(".xr-muted,.xr-dim,.xr-question").forEach(e=>e.classList.remove("xr-muted","xr-dim","xr-question"))
  }
 }
}
