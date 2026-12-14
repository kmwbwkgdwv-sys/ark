import {G} from '../js/state.js';
import {UI} from '../js/ui.js';
import {Player} from '../js/player.js';
import {Input} from '../js/input.js';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
assert(html.match(/id="menuBtns"[^]*?data-ui="scope"/));
const listeners={},nodes=new Map();
globalThis.window=globalThis;
globalThis.addEventListener=(name,fn)=>(listeners[name]??=[]).push(fn);
globalThis.matchMedia=q=>({matches:q.includes('coarse')});
function element(id){
 if(nodes.has(id))return nodes.get(id);
 const attrs={},cl=new Set(['hidden']),events={};
 const el={dataset:{},style:{},querySelector:()=>null,closest:q=>q==='[data-ui]'?el:null,
 addEventListener:(n,f)=>events[n]=f,click:()=>events.click({stopPropagation(){}}),
 classList:{contains:n=>cl.has(n),toggle:(n,on)=>on?cl.add(n):cl.delete(n),add:n=>cl.add(n),remove:n=>cl.delete(n)},
 getAttribute:n=>attrs[n],setAttribute:(n,x)=>attrs[n]=x};
 nodes.set(id,el);return el;
}
const btn=element('[data-ui="scope"]');btn.dataset.ui='scope';
globalThis.document={body:element('body'),querySelector:element,getElementById:k=>element('#'+k),querySelectorAll:k=>k==='[data-ui]'?[btn]:[],addEventListener(){},elementFromPoint:()=>btn};
G.started=true;G.game={aimRay:()=>({o:[0,0,0],d:[0,0,1]}),areaOf:()=>'s'};G.cr={list:new Map()};G.player=new Player();G.player.dead=false;
G.input=new Input(element('cv'));G.ui=new UI();
await new Promise(r=>setTimeout(r,20));
assert(btn.innerHTML.includes('<path'));
for(let i=0;i<2;i++){
 const touches=[{clientX:360,clientY:24,identifier:1}];
 for(const fn of listeners.touchstart)fn({touches,changedTouches:touches,cancelable:true,preventDefault(){},target:btn});
 G.ui.scopeHud(G.player);
 assert.equal(G.player.scope,i?0:4);
 assert.equal(btn.dataset.text,i?'望遠鏡':'戻る');
}
console.log('PASS touchstart, button, scope graphic, readout and close');
process.exit(0)
