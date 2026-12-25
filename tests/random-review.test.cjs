// node --test tests/random-review.test.cjs   (Node 22.15+ or 24, no vault or npm install)
const {test} = require("node:test")
const assert = require("node:assert/strict")
const {registerHooks} = require("node:module")

// Supply a minimal host while loading the actual, unbundled release.
const stub = require("node:url").pathToFileURL(__filename + ".host.cjs").href
const hook = registerHooks({
  resolve(id, context, next) {
    return id === "obsidian" ? {url:stub, shortCircuit:true} : next(id, context)
  },
  load(url, context, next) {
    if(url!==stub)return next(url, context)
    return {format:"commonjs",shortCircuit:true,source:"module.exports={Plugin:class {},Notice:class {}}"}
  }
})
const Study = require("../main.js")
hook.deregister()

async function fixture(notes, overrides={}) {
  const files = new Map(Object.keys(notes).map(path => [path, {path, extension:"md"}]))
  const opened = []
  const leaf = {
    view:{file:null, getViewType:()=>"markdown", getMode:()=>"preview",
      getViewData:()=>notes[leaf.view.file.path],
      setEphemeralState:({line})=>opened.push([leaf.view.file.path,line])},
    getViewState:()=>({state:{file:leaf.view.file?.path,mode:"preview"}}),
    async openFile(file) { leaf.view.file = file }
  }
  const vault = {
    getMarkdownFiles:()=>Array.from(files.values()), getAbstractFileByPath:path=>files.get(path),
    cachedRead:async file=>notes[file.path]
  }
  const workspace = {
    getMostRecentLeaf:()=>leaf, getLeavesOfType:()=>[leaf], getLeaf:()=>leaf,
    async revealLeaf() {}, setActiveLeaf() {}
  }
  const p = new Study()
  const commands = new Map()
  Object.assign(p, {
    app:{vault,workspace}, idx:new Map(), raw:new Map(), items:[], seq:0, version:0,
    guideLang:"en", paint(){}, refresh(){},
    addCommand(cmd) { commands.set(cmd.id,cmd) },
    s:{decks:[{id:1,name:"A"},{id:2,name:"B"}], groups:{},folders:{},sections:{},documents:{},
       marks:{},skip:{},options:{autoGroup:1},...overrides}
  })
  p.registerGroups()
  await p.loadNotes()
  const qs = path=>p.idx.get(path).qs
  const run = ()=>commands.get("random-review").callback()
  return {p, qs, run, opened, leaf, vault, workspace, commands}
}

test("first pass, shared notes, and exclusions use the same rules as progress", async t=>{
  const {p,qs,run,opened,commands}=await fixture({
    "shared.md":"### New\nQ: Seen\nQ: Complete",
    "second.md":"Q: Other",
    "off.md":"### Outside",
    "skip.md":"## First\n### Omit\n## Second\nQ: Omit this too",
    "document.md":"### Skip whole note",
    "twins.md":"### Twins\nQ: Twins",
    "ignore.md":"Q: Ignored"
  },{options:{autoGroup:1,omitFiles:"ignore"},groups:{"shared.md":[1,2],"second.md":2,"off.md":0},documents:{"document.md":true}})
  const [fresh,once,full]=qs("shared.md")
  p.s.skip[qs("skip.md")[0].key]=true
  p.s.sections[qs("skip.md")[1].sectionKey]=true
  p.s.marks[once.key]=1
  p.s.marks[full.key]=3
  const before=structuredClone(p.s)
  assert.equal(commands.get("random-review").hotkeys,undefined)
  const rng=t.mock.method(Math,"random",()=>0.51)
  assert.equal((await run()).key,qs("second.md")[0].key)
  assert.equal((await run()).key,fresh.key)
  rng.mock.mockImplementation(()=>0.999999)
  assert.equal((await p.randomReview(1)).key,fresh.key)
  assert.equal(await p.randomReview(99),undefined)
  assert.deepEqual(opened,[["second.md",0],["shared.md",0],["shared.md",0]])
  assert.deepEqual(p.s,before)
  // An explicit document override takes priority over item and section skips.
  p.s.documents["skip.md"]=false
  assert.equal((await run()).title,"Q: Omit this too")
})

test("one check has twice the weight of two, even with just one of each",async t=>{
  const {p,qs,run}=await fixture({"a.md":"### One\nQ: Two"})
  const [one,two]=qs("a.md")
  p.s.marks[one.key]=1
  p.s.marks[two.key]=2
  let r=0
  t.mock.method(Math,"random",()=>r)
  const counts=[0,0,0]
  for(let i=0;i<300;i++){
    r=(i+0.5)/300
    counts[p.mark(await run())]++
  }
  assert.deepEqual(counts,[0,200,100])
})

test("each question has its own chance, independent of group count or bucket size",async t=>{
  const {p,qs,run}=await fixture({"a.md":"### A\n### B","b.md":"### C"},
    {groups:{"a.md":[1,2]}})
  const [a,b,c]=[...qs("a.md"),...qs("b.md")]
  p.s.marks[a.key]=1
  p.s.marks[b.key]=1
  p.s.marks[c.key]=2
  const random=t.mock.method(Math,"random",()=>0)
  assert.equal((await run()).key,a.key)
  assert.equal((await run()).key,b.key)
  random.mock.mockImplementation(()=>0.79999)
  assert.equal((await run()).key,a.key)
  random.mock.mockImplementation(()=>0.8)
  assert.equal((await run()).key,c.key)
})

test("pending, skipped, duplicate and finished questions never trigger navigation",async()=>{
  const {p,qs,run,opened}=await fixture({"a.md":"### A","b.md":"Q: X\nQ: X"})
  const [a]=qs("a.md")
  p.indexed=false
  await run()
  p.indexed=true
  p.raw.get(a.path).list.pending=true
  await run()
  p.raw.get(a.path).list.pending=false
  p.s.skip[a.key]=true
  await run()
  p.s.skip[a.key]=false
  p.s.marks[a.key]=3
  await run()
  assert.deepEqual(opened,[])
})

test("a slow read cannot hijack another tab, review an obsolete line or duplicate a jump",async()=>{
  const {p,qs,run,opened,vault,workspace,leaf}=await fixture({"a.md":"### Original"})
  const [q]=qs("a.md")
  let finish
  vault.cachedRead=()=>new Promise(resolve=>{finish=resolve})
  const first=run()
  assert.equal(await run(),undefined)
  workspace.getMostRecentLeaf=()=>({view:{file:{path:"b.md"}}})
  finish(q.rev)
  await first
  workspace.getMostRecentLeaf=()=>leaf
  const moved=run()
  finish("\n"+q.rev)
  await moved
  const completed=run()
  p.s.marks[q.key]=3
  finish(q.rev)
  await completed
  delete p.s.marks[q.key]
  const unload=run()
  p.dead=true
  finish(q.rev)
  await unload
  assert.deepEqual(opened,[])
  assert.equal(leaf.view.file,null)
})

test("a deferred background tab is loaded once before focusing its exact question",async()=>{
  const {run,opened,leaf,vault,workspace}=await fixture({"saved.md":"## A\n### Ready"})
  const calls=[]
  const file=vault.getAbstractFileByPath("saved.md")
  const saved={
    isDeferred:true,view:{},getViewState:()=>({state:{file:file.path,mode:"preview"}}),
    async loadIfDeferred(){
      calls.push("load")
      this.isDeferred=false
      this.view={...leaf.view,file,getViewData:()=>"## A\n### Ready",
                 setEphemeralState:({line})=>opened.push([file.path,line])}
    }
  }
  workspace.getLeavesOfType=()=>[leaf,saved]
  workspace.revealLeaf=async target=>{assert.equal(target,saved);calls.push("reveal")}
  workspace.setActiveLeaf=target=>{assert.equal(target,saved);calls.push("activate")}
  await run()
  assert.deepEqual(calls,["load","reveal","activate"])
  assert.deepEqual(opened,[["saved.md",1]])
  assert.equal(leaf.view.file,null)
})
