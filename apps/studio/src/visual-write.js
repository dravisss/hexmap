import * as marked from '../vendor/marked.cjs';
import {renderMarkdown} from './markdown.js';

function markdown(n){
 if(n.nodeType===3)return n.nodeValue.replace(/([\\*_`[\]~])/g,'\\$1');
 const body=[...n.childNodes].map(markdown).join('');
 switch(n.tagName){
  case 'EM': case 'I':return '*'+body+'*';
  case 'STRONG': case 'B':return '**'+body+'**';
  case 'DEL':case 'STRIKE':return '~~'+body+'~~';
  case 'BR':return '\n';
  case 'DIV':case 'P':return (n.previousSibling?'\n\n':'')+body;
  case 'LI':return (n.parentElement.tagName==='OL'?Array.from(n.parentElement.children).indexOf(n)+1+'. ':'- ')+body.trim()+'\n';
  case 'UL':case 'OL':return '\n'+body+'\n';
  default:return body;
 }
}
export function visual(app){
 const form=document.querySelector('#content-form[data-simple]');
 if(!form||app.ui.editorMode!=='visual'||form.querySelector('.hm-page'))return;
 const input=form.querySelector('#content-body'),blocks=marked.lexer(input.value),page=document.createElement('div');
 page.className='hm-page inspect-content';
 input.closest('label').hidden=true;
 form.querySelector('#editor-preview').hidden=true;
 input.parentElement.parentElement.append(page);
 const editable=[];
 for(const token of blocks){
  if(token.type==='space')continue;
  const block=document.createElement('div');
  block.innerHTML=renderMarkdown(token.raw,app.p);
  if(!editable.length&&!page.children.length&&token.type==='heading'&&block.textContent.trim()===form.querySelector('#content-title').value.trim()){
   block.hidden=true;page.append(block);continue;
  }
  page.append(block);
  if(['paragraph','heading','list'].includes(token.type)&&!block.querySelector('li ul,li ol,li p,li input')&&!block.querySelector('a,img,code,input,table,.image-reference')&&!/\[\[|^\s{4}|<\w/.test(token.raw)){
   const node=block.firstElementChild;if(node)editable.push({node,token});
  }else block.title='Abra o Markdown para editar este trecho';
 }
 if(!editable.length||editable.at(-1).token.type!=='paragraph'){
  const node=document.createElement('p'),token={raw:''};page.append(node);blocks.push(token);editable.push({node,token});
 }
 for(const {node,token} of editable){
  node.contentEditable='true';node.setAttribute('aria-label','Escreva uma nota');node.setAttribute('role','textbox');
  node.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&!e.ctrlKey&&!e.metaKey&&token.type!=='list'){e.preventDefault();document.execCommand('insertLineBreak')}};
  node.onpaste=e=>{e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'))};
  node.ondrop=e=>e.preventDefault();
  node.oninput=()=>{
   const prefix=token.type==='heading'?'#'.repeat(token.depth)+' ':'';
   const gap=token.raw.match(/\n+$/)?.[0]||'';
   const text=markdown(node).trimEnd();
   token.raw=(node===page.lastElementChild&&blocks.length>1&&token===blocks.at(-1)&&!token.type?'\n\n':'')+prefix+text+gap;
   input.value=blocks.map(t=>t.raw).join('');
  };
 }
 const tools=document.createElement('div');tools.className='hm-type';
 for(const [name,cmd,symbol] of [['Negrito','bold','N'],['Itálico','italic','I'],['Riscar','strikeThrough','S']]){
  const b=document.createElement('button');b.type='button';b.title=name;b.setAttribute('aria-label',name);
  b.textContent=symbol;b.onmousedown=e=>e.preventDefault();
  b.onclick=()=>{if(page.contains(document.activeElement))document.execCommand(cmd)};
  tools.append(b);
 }
 page.prepend(tools);
}
