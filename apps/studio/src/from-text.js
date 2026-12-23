import {createNote,createRelation,createCluster} from './core.js'
import {esc} from './util.js'
const $=s=>document.querySelector(s)
const example='Atendimento\nOs pedidos chegam incompletos → A equipe precisa pedir detalhes\nA resposta demora.\n\nEntrega\nO trabalho começa tarde. O prazo fica apertado.'
function parse(value,bySentence){
 const groups=[],single=!value.trim().includes('\n\n')
 for(const block of value.trim().split(/\n\s*\n/)){
  const lines=block.split('\n').map(x=>x.trim()).filter(Boolean)
  const heading=lines.length>1&&(/^#/.test(lines[0])||(!single&&lines[0].length<52&&!/[.!?→]|->/.test(lines[0])))?lines.shift().replace(/^#+\s*/,''):''
  const items=[]
  for(const line of lines){
   const parts=bySentence?line.split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9])/):[line]
   for(const part of parts)part.split(/\s*(?:→|->)\s*/).filter(Boolean).forEach((phrase,i)=>{
    const raw=phrase.replace(/^[-*•]\s+/,'')
    items.push({raw,source:line,title:raw.length>64?raw.slice(0,61).replace(/\s+\S*$/,'')+'…':raw,linked:i>0})
   })
  }
  if(items.length)groups.push({heading,items})
 }
 return groups
}
export function fromText(a,initial=''){
 const before=a.p
 const render=()=>{
  const groups=parse($('#raw-text').value,$('#split-text').checked)
  const count=groups.reduce((n,g)=>n+g.items.length,0)
  const links=groups.flatMap(g=>g.items).filter(x=>x.linked).length
  $('#make-text').disabled=!count||count>150
  $('#text-count').textContent=count>150?'Selecione um trecho de até 150 ideias.':count?`${count} ideia${count===1?'':'s'} · ${links} ligaç${links===1?'ão':'ões'}`:'Cole um trecho ou experimente o exemplo.'
  $('#extract').innerHTML=count>150?'':groups.map(g=>`<section>${g.heading?'<strong>'+esc(g.heading)+'</strong>':''}${g.items.map(n=>`<label><input type="checkbox" checked><span>${n.linked?'→ ':''}${esc(n.title)}</span></label>`).join('')}</section>`).join('')
  const checks=[...$('#extract').querySelectorAll('input')]
  function selected(){
   const dest=[],all=groups.flatMap(g=>g.items)
   all.forEach((item,i)=>{item.keep=checks[i]?.checked})
   for(const g of groups){
    const items=g.items.filter(x=>x.keep).map(x=>({...x,linked:x.linked&&g.items[g.items.indexOf(x)-1]?.keep}))
    if(items.length)dest.push({...g,items})
   }
   return dest
  }
  $('#extract').onchange=()=>{
   const items=selected().flatMap(g=>g.items)
   $('#make-text').disabled=!items.length
   $('#text-count').textContent=items.length+' selecionada(s) · '+items.filter(x=>x.linked).length+' ligação(ões)'
  }
  $('#make-text').onclick=()=>{
   if(a.p!==before){a.toast('O mapa mudou. Reabra o texto para conferir.');return}
   const picked=selected()
   if(!picked.length)return
   const ok=a.mutate('Transformar texto em ideias',p=>{
    let row=0
    for(const group of picked){
     const ids=[]
     let prev
     group.items.forEach(({title,source,linked},i)=>{
      const r=row+Math.floor(i/4)*2
      const n=createNote(p,{title,body:source,q:(i%4)*2-Math.floor(r/2),r})
      if(linked&&prev)createRelation(p,{type:'hex',id:prev},{type:'hex',id:n.id})
      ids.push(n.id);prev=n.id
     })
     if(group.heading)createCluster(p,ids,group.heading)
     row+=Math.ceil(ids.length/4)*2+1
    }
    if(p.meta.title==='Mapa sem título')p.meta.title=picked[0].heading||picked[0].items[0].title
    return true
   })
   if(ok){a.closeDialog();a.fit();a.toast('Abra uma ideia para ler a linha de onde ela veio.','info')}
  }
 }
 a.dialog('Do texto ao mapa',`<div class="hx-text"><label for="raw-text">Cole suas anotações</label><textarea id="raw-text" rows="6" placeholder="Uma ideia por linha. Use → para ligar duas ideias.">${esc(initial)}</textarea><div><button id="sample-text">Usar exemplo</button><label><input type="checkbox" id="split-text" checked> Separar frases</label></div><p>Uma linha curta no início de cada bloco pode virar o nome do grupo. Só as setas criam ligações. Confira o que quer levar para o mapa.</p><strong id="text-count" aria-live="polite"></strong><div id="extract"></div></div>`,{kind:'hx-text',footer:'<button data-action="close-dialog">Cancelar</button><button id="make-text" class="primary">Criar no mapa</button>'})
 $('#sample-text').onclick=()=>{$('#raw-text').value=example;render()}
 $('#raw-text').oninput=$('#split-text').onchange=render
 render()
 $('#raw-text').focus()
}
