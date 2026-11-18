// Isolated visual prototype. Never reads extension storage or preview workspace keys.
const seed = [
 {id:'city',title:'为什么城市夜晚更热？',topic:'城市气候',summary:'建筑蓄热与辐射冷却，哪个因素影响更大？',conclusion:'比较不同城市前，需要先统一湿度、风速和测量时刻。',pages:[
  {id:'a',title:'城市热岛：从一个问题开始',host:'wikipedia.org',x:20,y:135,parent:null,open:false,note:''},
  {id:'b',title:'建筑材料如何储存热量',host:'nature.com',x:290,y:35,parent:'a',open:false,note:'留意热容量和热传导率的区别。'},
  {id:'c',title:'夜间辐射冷却的观测数据',host:'nasa.gov',x:560,y:35,parent:'b',open:true,note:'下一步核对湿度、风速和测量时刻。'},
  {id:'d',title:'地表覆盖与城市温差',host:'sciencedirect.com',x:290,y:245,parent:'a',open:false,note:''},
  {id:'e',title:'树冠覆盖率的比较研究',host:'pnas.org',x:560,y:245,parent:'d',open:true,note:''}]},
 {id:'shade',title:'树荫能降低多少温度？',topic:'城市气候',summary:'地表温度与体感温度，需要分开比较。',conclusion:'',pages:[
  {id:'s1',title:'树荫降温：如何定义效果',host:'wikipedia.org',x:20,y:135,open:false,note:''},
  {id:'s2',title:'地表温度的观测方法',host:'nature.com',x:290,y:135,parent:'s1',open:false,note:'观测时间会影响结论。'},
  {id:'s3',title:'同一街区的日照与树荫',host:'sciencedirect.com',x:560,y:135,parent:'s2',open:true,note:''}]},
 {id:'method',title:'如何读懂一项研究？',topic:'阅读方法',summary:'从摘要回到方法，检查结论适用的条件。',conclusion:'先检查样本与方法，再决定结论能否迁移。',pages:[
  {id:'m1',title:'找到论文真正回答的问题',host:'nature.com',x:20,y:135,open:false,note:''},
  {id:'m2',title:'样本、方法与研究局限',host:'pubmed.ncbi.nlm.nih.gov',x:290,y:135,parent:'m1',open:false,note:'区分相关性与因果性。'},
  {id:'m3',title:'整理证据与反例',host:'wikipedia.org',x:560,y:135,parent:'m2',open:false,note:''}]}
];
let work=structuredClone(seed),focus=null,filter='active',tab='path',selected=new Set(),query='',paused=false,undo=[],aiUndo=[],aiIgnored=new Set(),aiApplied=new Set(),aiManual=new Set(),aiDrafts=new Map(),aiMeta=new Map(),sheet=null,theme='light',scale=100,aiMode='local',aiEndpoint='',aiModel='',aiKey='';
const $=s=>document.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const current=()=>work.find(t=>t.id===focus),active=t=>!t.pages.length||t.pages.some(p=>p.open),allPages=()=>work.flatMap(t=>t.pages),button=(label,action,cls='button',attrs='')=>`<button class="${cls}" data-action="${action}" ${attrs}>${label}</button>`;
function notify(message){$('#toast').textContent=message;$('#toast').classList.remove('hidden');clearTimeout(notify.timer);notify.timer=setTimeout(()=>$('#toast').classList.add('hidden'),3500)}
function trail(t){return t.pages.filter(p=>p.open).at(-1)||t.pages.at(-1)}
function route(id){focus=id||null;selected.clear();tab='path';query='';sheet=null;history.pushState({},'',id?'#'+id:location.pathname);render()}
function render(){
 const t=current(),p=selected.size===1?t?.pages.find(p=>selected.has(p.id)):null,count=work.filter(active).length;
 document.documentElement.dataset.theme=theme==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):theme;
 document.documentElement.style.fontSize=scale+'%';
 document.body.innerHTML=`<div class="shell"><aside class="rail"><div class="brand"><span class="mark">S</span><div><strong>Spatial Canvas</strong><small>给探索留一条回路</small></div></div><nav class="rail-nav">${button('继续探索 <span>'+count+'</span>','home','rail-item '+(!focus&&filter==='active'?'active':''))}${button('历史探索 <span>'+work.filter(t=>!active(t)).length+'</span>','history','rail-item '+(!focus&&filter==='history'?'active':''))}</nav><div class="rail-divider"></div><div class="rail-title">最近的问题</div><div class="rail-list">${work.map(t=>`<button class="rail-item ${focus===t.id?'active':''}" data-open="${t.id}"><i class="dot" style="${active(t)?'':'background:var(--closed)'}"></i><span><b>${esc(t.title)}</b><small>${active(t)?t.pages.filter(p=>p.open).length+' 个网页打开':'已暂存'} · ${t.pages.length} 步</small></span></button>`).join('')}</div><div class="rail-footer"><span class="prototype-badge">交互原型 · 示例数据</span><p>不会读取或修改真实浏览记录</p>${button('外观与阅读','settings','button ghost')}${button('重置演示','reset','button ghost')}</div></aside><main class="main"><header class="topbar"><div class="crumb"><span>${t?'探索 / '+esc(t.topic):'我的工作区'}</span><strong>${t?'浏览路径':'探索'}</strong></div><label class="search"><span aria-hidden="true">⌕</span><input id="search" aria-label="搜索全部示例资料" placeholder="搜索问题、网页、笔记" value="${esc(query)}"><kbd>/</kbd></label><div class="top-actions">${button((paused?'Ⅱ 已暂停':'● 正在记录'),'record','recording',`aria-pressed="${!paused}"`)}${button('＋ 新问题','new','button primary')}</div></header><div class="content">${t?detail(t,p):overview()}</div></main></div><div id="toast" class="toast hidden" role="status"></div>${sheet&&sheet!=='ai'?dialog():''}`;
 $('#search').addEventListener('input',e=>{query=e.target.value;focus=null;selected.clear();const pos=e.target.selectionStart;render();$('#search').focus();$('#search').setSelectionRange(pos,pos)});
 const note=$('#note');if(note)note.addEventListener('input',e=>{p.note=e.target.value;$('#save-status').textContent='已保存到本次原型';});
 const conclusion=$('#conclusion');if(conclusion)conclusion.addEventListener('input',e=>{t.conclusion=e.target.value;});
 if(sheet&&sheet!=='ai')$('#dialog-close').focus();
 wireDrag();
}
function overview(){
 const items=work.filter(t=>query?`${t.title} ${t.topic} ${t.pages.map(p=>p.title+' '+p.host+' '+p.note).join(' ')}`.toLowerCase().includes(query.toLowerCase()):filter==='history'?!active(t):active(t));
 return `<section class="overview"><div class="overview-head"><div><span class="eyebrow">${query?'查找线索':filter==='history'?'随时可以回来':'接着上次的问题'}</span><h1>${query?'搜索结果':filter==='history'?'留在这里的探索':'继续探索'}</h1><p>${query?'搜索包含打开和已收起的页面。':filter==='history'?'网页已关闭，走过的路径还在。':'先找回上下文，再打开下一个网页。'}</p></div><span class="eyebrow">${items.length} 条探索</span></div><div class="explorations">${items.map((t,i)=>`<article class="explore-card ${i===0?'active-card':''}"><header><div><span class="eyebrow">${esc(t.topic)}</span><h3>${esc(t.title)}</h3></div><span class="state ${active(t)?'':'parked'}"><i></i>${active(t)?'进行中':'暂存'}</span></header><p>${esc(t.summary)}</p><div class="explore-meta"><span><b>${t.pages.length}</b> 个步骤</span><span><b>${t.pages.filter(p=>p.open).length}</b> 个网页打开</span><span><b>${t.pages.filter(p=>p.note).length}</b> 条笔记</span></div><div class="explore-next"><span class="last-step"><i></i>${trail(t)?'上次停在：'+esc(trail(t).title):'问题已留下，等待第一条线索'}</span><button data-open="${t.id}">继续这条探索 <span aria-hidden="true">↗</span></button></div></article>`).join('')}</div>${!items.length?'<div class="empty-message">'+(query?'没有匹配的资料，试试其他关键词。':'这里还没有探索。你可以新建问题，或切换到另一种状态。')+'</div>':''}<div class="section-head"><span>${query?'':filter==='active'?'已收起的探索留在历史中，不占用当前工作区。':'关闭页面是暂停，移除记录才是删除。'}</span>${filter==='active'&&!query?button('查看历史 →','history','button ghost'):''}</div></section>`;
}
const aiOpenFor=t=>sheet==='ai'&&focus===t.id;
function aiIdeas(t){
 if(!t||!t.pages.length)return null;
 const ideas={
  city:{name:'城市夜间热岛：成因与观测条件',topic:'城市热环境',summary:'这条路径从城市热岛出发，沿着建筑蓄热、地表覆盖和夜间辐射冷却展开；下一步应统一湿度、风速与测量时刻，再比较不同城市的数据。',gap:'还没有在同一组湿度、风速和测量时刻下比较不同城市。'},
  shade:{name:'树荫降温效果：定义与观测方法',topic:'城市热环境',summary:'这条路径正在区分地表温度与体感温度，并记录了观测时间对结论的影响；下一步可以统一观测时段，再比较日照和树荫。',gap:'记录里还没有体现地表温度与体感温度的统一测量条件。'},
  method:{name:'研究阅读：从问题到证据',topic:'研究阅读',summary:'这条路径从研究问题进入样本、方法和局限，再回到证据与反例；已有笔记强调了相关性与因果性的区别。',gap:'还没有留下一个具体反例，来检验当前结论是否能迁移。'}
 };
 const idea=ideas[t.id]||{name:t.title,topic:t.topic,summary:t.conclusion||'资料还不足以生成路径摘要。',gap:'当前探索的页面和笔记还不足以提出可靠的待核对问题。'};
 return {...idea,source:t.pages.slice(0,3).map(p=>p.id)};
}
function pageSnapshot(p){return p?{title:p.title,host:p.host}:null}
function aiSuggestionsFor(t){
 const i=aiIdeas(t);if(!i)return [];
 const items=[
  {field:'name',label:'建议命名',target:'title',value:i.name,detail:'只会修改探索标题，你可以先编辑再采用。'},
  {field:'topic',label:'建议主题',target:'topic',value:i.topic,detail:'只会修改主题归属，不会改变浏览路径。'},
  {field:'summary',label:'路径摘要',target:'summary',value:i.summary,detail:'写入独立摘要，不会覆盖阶段结论或网页笔记。'},
  {field:'gap',label:'待核对问题',target:'openQuestions',value:i.gap,detail:'基于现有标题、路径和笔记提出，采用后会显示在证据页。'}
 ];
 return items.map(item=>{
  const key=`${t.id}:${item.field}`,meta=aiMeta.get(key)||{explorationId:t.id,field:item.target,original:fieldValue(t,item.target),generated:item.value,sourceIds:i.source,sourceSnapshot:Object.fromEntries(i.source.map(id=>[id,pageSnapshot(t.pages.find(p=>p.id===id))]))};
  if(!meta.generated)meta.generated=item.value;
  aiMeta.set(key,meta);if(!aiDrafts.has(key))aiDrafts.set(key,item.value);
  return {...item,key,value:aiDrafts.get(key),...meta};
 });
}
function aiStale(t,s){return !t||!s.sourceIds?.length||s.sourceIds.some(id=>{const p=t.pages.find(page=>page.id===id),old=s.sourceSnapshot?.[id];return !p||!old||p.title!==old.title||p.host!==old.host})}
function aiStatus(t,s){if(aiStale(t,s))return '来源已失效';if(aiApplied.has(s.key))return '已采用';if(aiIgnored.has(s.key))return '已忽略';if(aiManual.has(s.key))return '手动修改';return '待确认'}
function fieldValue(t,field){return field==='openQuestions'?structuredClone(t.openQuestions||[]):t[field]??''}
function setFieldValue(t,field,value){if(field==='openQuestions')t.openQuestions=structuredClone(value);else t[field]=value}
function sameValue(a,b){return JSON.stringify(a)===JSON.stringify(b)}
function undoAi(key){
 const index=aiUndo.findLastIndex(p=>p.key===key),patch=index<0?null:aiUndo[index];
 if(!patch){notify('没有可撤销的这条建议');return false}
 const patches=patch.batch?patch.patches:[patch];
 if(patches.some(item=>{const t=work.find(x=>x.id===item.target.explorationId);return !t||!sameValue(fieldValue(t,item.target.field),item.after)})){notify('内容已变化，请重新检查后再撤销');return false}
 patches.reverse().forEach(item=>{const t=work.find(x=>x.id===item.target.explorationId);setFieldValue(t,item.target.field,item.before);aiApplied.delete(item.key)});
 aiUndo.splice(index,1);render();notify(patch.batch?'已整体撤销整理建议':'已撤销这条建议');return true;
}
function applyAiBatch(t){
 const list=aiSuggestionsFor(t),selectedKeys=new Set([...document.querySelectorAll('[data-ai-select]:checked')].map(el=>el.dataset.aiSelect)),patches=[];
 list.filter(s=>selectedKeys.has(s.key)&&aiStatus(t,s)==='待确认'&&!aiManual.has(s.key)).forEach(s=>{const draft=(aiDrafts.get(s.key)||'').trim();if(!draft||aiStale(t,s))return;const before=fieldValue(t,s.target),after=s.target==='openQuestions'?[...before,...(before.includes(draft)?[]:[draft])]:draft;patches.push({key:s.key,target:{explorationId:t.id,field:s.target},before,after});setFieldValue(t,s.target,after);aiApplied.add(s.key)});
 if(!patches.length){notify('没有可应用的建议');return}
 aiUndo.push({key:'batch-'+Date.now(),batch:true,patches});render();notify(`已应用 ${patches.length} 条建议 · Ctrl+Z 可整体撤销`);
}
function aiPanel(t){
 const list=aiSuggestionsFor(t),pending=list.filter(s=>aiStatus(t,s)==='待确认').length;
 const card=s=>{const status=aiStatus(t,s),sources=s.sourceIds.map(id=>{const p=t.pages.find(page=>page.id===id);return p?button(esc(p.title),'locate-ai','button ghost',`data-id="${id}"`):''}).join(''),old=s.target==='openQuestions'?(s.original||[]).join('；'):(s.original||'');return `<article class="ai-suggestion ${status!=='待确认'?'settled':''}"><div class="ai-suggestion-head"><label class="ai-select"><input type="checkbox" data-ai-select="${s.key}" ${status==='待确认'?'checked':''} ${status!=='待确认'?'disabled':''}>纳入草案</label><span class="ai-kind">${s.label}</span><span class="ai-status">${status}</span></div><div class="ai-diff"><div class="ai-original"><span>原内容</span><mark>${esc(old||'尚未填写')}</mark></div><span class="ai-arrow">→</span><textarea data-ai-edit="${s.key}" rows="3" ${status==='来源已失效'?'disabled':''}>${esc(s.value)}</textarea></div><p>${esc(s.detail)}</p><div class="ai-source">${sources||'来源已失效，无法采用'}</div><div class="ai-actions">${status==='已采用'?button('撤销','ai-undo','button ghost',`data-ai-id="${s.key}"`):status==='待确认'?button('移出草案','ai-ignore','button ghost',`data-ai-id="${s.key}"`):''}</div></article>`};
 return `<aside class="ai-panel" aria-label="整理建议"><div class="ai-panel-head"><div><span class="eyebrow">${aiMode==='local'?'本地预设':'配置入口'}</span><h2>整理草案</h2></div>${button('×','close-ai','button ghost','aria-label="关闭整理建议"')}</div><p class="ai-disclaimer">${aiMode==='local'?'预设示例 · 未调用模型':'原型不会发送数据 · API 尚未接入'}</p>${list.length?`<div class="ai-batch-summary"><span>${pending} 项建议 · 只修改整理字段</span>${button('应用选中建议','ai-apply-all','button primary')} ${button('稍后处理','close-ai','button ghost')}</div>${list.map(card).join('')}`:'<p class="empty-message">这条探索还没有网页，暂不生成整理建议。</p>'}</aside>`;
}
function detail(t,p){
 return `<section class="detail active"><div class="detail-head"><div class="detail-title">${button('← 所有探索','home','back')}<h1>${esc(t.title)}</h1><p>${t.pages.length} 个步骤 · ${t.pages.filter(p=>p.open).length} 个网页打开 <span style="margin-left:12px">${esc(t.topic)}</span></p></div><div class="detail-actions">${t.pages.length?button('<span class="organize-mark" aria-hidden="true">⌁</span><span>整理建议</span><span class="suggestion-count">4</span>','ai','button organize-button','aria-label="打开整理建议"'):''} ${button('移除这条探索','remove-exploration','button ghost')}</div></div>${aiOpenFor(t)?aiPanel(t):''}<div class="detail-tabs">${button('路径','path','tab '+(tab==='path'?'active':''))}${button('笔记与结论 · '+t.pages.filter(p=>p.note).length,'evidence','tab '+(tab==='evidence'?'active':''))}<span style="margin-left:auto;color:var(--muted);font-size:12px">${tab==='path'?'拖动调整 · Ctrl 点击多选':'你的判断，留在这里'}</span></div>${tab==='path'?`<div class="detail-grid" style="grid-template-columns:${p?'minmax(0,1fr) 260px':'minmax(0,1fr)'}"><div class="path-canvas"><div class="path-grid" style="width:790px;height:400px"><svg width="790" height="400" style="position:absolute;pointer-events:none" aria-label="页面之间的浏览来源" role="img">${t.pages.filter(p=>p.parent&&t.pages.some(a=>a.id===p.parent)).map(p=>{const a=t.pages.find(a=>a.id===p.parent);return `<path d="M ${a.x+196} ${a.y+52} C ${a.x+235} ${a.y+52}, ${p.x-40} ${p.y+52}, ${p.x} ${p.y+52}" fill="none" stroke="var(--line-strong,var(--closed))" stroke-width="1.5"/>`}).join('')}</svg>${t.pages.map(p=>`<article tabindex="0" role="button" aria-label="${esc(p.title)}" aria-pressed="${selected.has(p.id)}" data-node="${p.id}" class="path-node ${p.open?'current':'closed'} ${selected.has(p.id)?'node-selected':''}" style="left:${p.x}px;top:${p.y}px"><div class="node-status"><i></i>${p.open?'网页打开':'历史步骤'}<span style="margin-left:auto">${p.parent?'':'起点'}</span></div><h4>${esc(p.title)}</h4><small>${esc(p.host)}</small>${p.note?'<div class="node-markers"><span class="note">有笔记</span></div>':''}</article>`).join('')}</div><div class="section-head" style="margin:0"><span>实线表示浏览来源 · 灰色节点仍可继续</span>${button('整理路径','arrange','button ghost')}</div></div>${p?inspector(t,p):''}</div>${selected.size>1?`<div class="batch-toolbar"><span>已选 ${selected.size} 个节点</span>${button('收起网页','close-selected')}${button('移除记录','remove-selected')}${button('取消选择','deselect','button ghost')}</div>`:''}`:`<div class="evidence-list"><label>阶段结论<textarea id="conclusion" rows="3" placeholder="目前知道什么？还有什么没有解决？">${esc(t.conclusion)}</textarea></label>${t.openQuestions?.length?`<section class="open-questions"><h3>待核对问题</h3><ul>${t.openQuestions.map(q=>`<li>${esc(q)}</li>`).join('')}</ul></section>`:''}${t.pages.filter(p=>p.note).map(p=>`<article class="evidence-row"><h3>${esc(p.title)}</h3><p>${esc(p.note)}</p>${button('定位到路径','locate','button ghost',`data-id="${p.id}"`)}</article>`).join('')}${!t.pages.some(p=>p.note)&&!t.openQuestions?.length?'<p class="empty-message">还没有笔记。点击路径中的网页，可以记录一条线索。</p>':''}</div>`}</section>`;
}
function inspector(t,p){return `<aside class="inspector" aria-label="节点资料"><div style="display:flex;justify-content:space-between"><span class="eyebrow">节点资料</span>${button('×','deselect','button ghost','aria-label="关闭资料抽屉"')}</div><h2>${esc(p.title)}</h2><div class="url">${esc(p.host)}</div><dl><dt>页面</dt><dd>${p.open?'打开中':'已收起'}</dd><dt>来自</dt><dd>${esc(t.pages.find(a=>a.id===p.parent)?.title||'独立起点')}</dd></dl><hr><label for="note">笔记</label><textarea id="note" placeholder="这条线索说明了什么？">${esc(p.note)}</textarea><small id="save-status" style="display:block;margin-top:7px;color:var(--muted)">自动保存到本次原型</small><hr>${button(p.open?'收起网页':'继续浏览（模拟）','toggle-page','button primary','style="width:100%"')}${button('移除记录','remove-selected','button ghost','style="width:100%;margin-top:8px"')}</aside>`}
function dialog(){const t=current();let body='',title='';
 if(sheet==='settings'){title='外观与阅读';body=`<label>颜色模式<select id="theme"><option value="light" ${theme==='light'?'selected':''}>浅色</option><option value="dark" ${theme==='dark'?'selected':''}>深色</option><option value="system" ${theme==='system'?'selected':''}>跟随系统</option></select></label><label>字体大小<select id="scale">${[100,115,130].map(n=>`<option ${scale===n?'selected':''}>${n}</option>`).join('')}</select></label><hr><p class="settings-label">整理建议（原型入口）</p><label class="settings-choice"><input type="radio" name="ai-mode" value="local" ${aiMode==='local'?'checked':''}>本地预设示例（未调用模型）</label><label class="settings-choice"><input type="radio" name="ai-mode" value="api" ${aiMode==='api'?'checked':''}>API 配置入口（尚未接入）</label>${aiMode==='api'?`<label>API 地址<input id="ai-endpoint" value="${esc(aiEndpoint)}" placeholder="https://api.example.com/v1" autocomplete="off"></label><label>模型名称<input id="ai-model" value="${esc(aiModel)}" placeholder="例如 gpt-4.1-mini" autocomplete="off"></label><label>API Key<input id="ai-key" type="password" placeholder="仅保存在当前页面，不会回填" autocomplete="new-password"></label>`:''}<p>当前版本只展示整理建议交互，不会真实发送网页内容。</p>`}
 if(sheet==='new'){title='留下一个问题';body='<label>这次想弄清楚什么？<input id="question" maxlength="160" placeholder="例如：哪种隔热材料更合适？"></label><div class="modal-actions">'+button('创建探索','create','button primary')+'</div>'}
 if(sheet?.kind==='delete'){title=sheet.exploration?'移除整条探索？':'移除选中的记录？';const targets=t.pages.filter(p=>sheet.ids.includes(p.id));body=`<p>将移除 ${targets.length} 个节点，其中 ${targets.filter(p=>!p.open).length} 个已收起、${targets.filter(p=>p.note).length} 个有笔记。${sheet.exploration?'问题和阶段结论也会一并移除。':''}</p><label style="display:flex;gap:8px;align-items:center"><input id="close-tabs" type="checkbox" style="width:auto">同时关闭对应网页（模拟）</label><p>本次原型中可撤销，不影响真实浏览器。</p><div class="modal-actions">${button('取消','dismiss')}${button('确认移除','confirm-delete','button primary')}</div>`}
 return `<div class="sheet-overlay"><section class="settings-sheet" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div style="display:flex;align-items:center;justify-content:space-between"><h2 id="dialog-title">${title}</h2>${button('×','dismiss','button ghost','id="dialog-close" aria-label="关闭对话框"')}</div>${body}</section></div>`;
}
document.addEventListener('click',e=>{
 const open=e.target.closest('[data-open]');if(open){route(open.dataset.open);return}
 const node=e.target.closest('[data-node]');if(node&&!dragged){if(e.ctrlKey||e.metaKey){selected.has(node.dataset.node)?selected.delete(node.dataset.node):selected.add(node.dataset.node)}else selected=new Set([node.dataset.node]);render();return}dragged=false;
 const b=e.target.closest('[data-action]');if(!b)return;
 const a=b.dataset.action,t=current(),p=t?.pages.find(p=>selected.has(p.id));
 if(a==='home'||a==='history'){filter=a==='history'?'history':'active';route(null);return}
 if(a==='record'){paused=!paused;render();notify(paused?'原型记录状态已暂停':'原型记录状态已恢复');return}
 if(a==='settings'||a==='new'){sheet=a;render();return}
 if(a==='ai'){sheet='ai';render();return}
 if(a==='close-ai'){sheet=null;render();return}
 if(a==='dismiss'){sheet=null;render();return}
 if(a==='path'||a==='evidence'){tab=a;render();return}
 if(a==='locate'){selected=new Set([b.dataset.id]);tab='path';render();return}
 if(a==='locate-ai'){sheet='ai';selected=new Set([b.dataset.id]);tab='path';render();return}
 if(a==='deselect'){selected.clear();render();return}
 if(a==='toggle-page'){p.open=!p.open;render();notify(p.open?'已模拟重新打开，路径保留':'网页已收起，浏览路径保留');return}
 if(a==='close-selected'){t.pages.filter(p=>selected.has(p.id)).forEach(p=>p.open=false);render();notify('选中网页已收起，记录仍在');return}
 if(a==='remove-selected'||a==='remove-exploration'){sheet={kind:'delete',ids:a==='remove-exploration'?t.pages.map(p=>p.id):[...selected],exploration:a==='remove-exploration'};render();return}
 if(a==='confirm-delete'){undo.push(structuredClone(work));if(sheet.exploration)work=work.filter(a=>a.id!==t.id);else {const removed=new Set(sheet.ids);t.pages.filter(p=>!removed.has(p.id)).forEach(p=>{while(p.parent&&removed.has(p.parent))p.parent=t.pages.find(a=>a.id===p.parent)?.parent||null});t.pages=t.pages.filter(p=>!removed.has(p.id));}sheet=null;selected.clear();if(!current())focus=null;render();notify('记录已移除 · 按 Ctrl+Z 撤销');return}
 if(a==='create'){const title=$('#question').value.trim();if(!title){$('#question').focus();return}const id='new-'+Date.now();work.unshift({id,title,topic:'待归类',summary:'',conclusion:'',pages:[]});route(id);return}
 if(a==='arrange'){const original=seed.find(a=>a.id===t.id);t.pages.forEach(p=>{const o=original?.pages.find(a=>a.id===p.id);if(o){p.x=o.x;p.y=o.y}});render();return}
 if(a==='ai-apply-all'){applyAiBatch(t);return}
 if(a==='ai-apply'||a==='ai-ignore'||a==='ai-undo'){
  const key=b.dataset.aiId,s=aiSuggestionsFor(t).find(item=>item.key===key);if(!s)return;
  if(a==='ai-ignore'){aiIgnored.add(key);render();notify('建议已忽略，本次探索中不再重复显示');return}
  if(a==='ai-undo'){undoAi(key);return}
  if(aiStale(t,s)){render();notify('来源已失效，请重新打开整理建议');return}
  const before=fieldValue(t,s.target),draft=(aiDrafts.get(key)??s.value).trim();if(!draft)return;
  const after=s.target==='openQuestions'?[...before,...(before.includes(draft)?[]:[draft])]:draft;
  aiUndo.push({key,target:{explorationId:t.id,field:s.target},before,after});setFieldValue(t,s.target,after);aiApplied.add(key);render();notify('已采用建议 · 只修改 '+({title:'探索标题',topic:'主题',summary:'路径摘要',openQuestions:'待核对问题'}[s.target]));return
 }
 if(a==='reset'){work=structuredClone(seed);undo=[];aiUndo=[];aiIgnored.clear();aiApplied.clear();aiManual.clear();aiDrafts.clear();aiMeta.clear();aiEndpoint='';aiModel='';aiKey='';aiMode='local';paused=false;filter='active';route(null)}
});
document.addEventListener('input',e=>{if(e.target.dataset.aiEdit){aiDrafts.set(e.target.dataset.aiEdit,e.target.value);const meta=aiMeta.get(e.target.dataset.aiEdit);if(meta&&e.target.value.trim()!==String(meta.generated).trim())aiManual.add(e.target.dataset.aiEdit)}if(e.target.id==='ai-endpoint')aiEndpoint=e.target.value;if(e.target.id==='ai-model')aiModel=e.target.value;if(e.target.id==='ai-key')aiKey=e.target.value});
document.addEventListener('change',e=>{if(e.target.id==='theme'){theme=e.target.value;render()}if(e.target.id==='scale'){scale=Number(e.target.value);render()}if(e.target.name==='ai-mode'){aiMode=e.target.value;render()}});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){sheet=null;selected.clear();render();return}
 if(sheet&&e.key==='Tab'){const els=[...document.querySelectorAll('.settings-sheet button,.settings-sheet input,.settings-sheet select')];if(e.shiftKey&&document.activeElement===els[0]){e.preventDefault();els.at(-1).focus()}else if(!e.shiftKey&&document.activeElement===els.at(-1)){e.preventDefault();els[0].focus()}return}
 if(e.target.closest('input,textarea,select'))return;
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();if(aiUndo.length){undoAi(aiUndo.at(-1).key);return}if(undo.length){work=undo.pop();render();notify('已恢复上次移除的记录')}return}
 if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-node]')){e.preventDefault();e.target.click()}
 if(e.key==='/'){e.preventDefault();$('#search').focus()}
});
window.addEventListener('popstate',()=>{focus=decodeURIComponent(location.hash.slice(1))||null;selected.clear();render()});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{if(theme==='system')render()});
let dragged=false;
function wireDrag(){
 document.querySelectorAll('[data-node]').forEach(el=>{
  el.addEventListener('pointerdown',e=>{
   if(e.button!==0)return;
   const p=current().pages.find(p=>p.id===el.dataset.node),start={x:e.clientX,y:e.clientY,px:p.x,py:p.y};
   el.setPointerCapture(e.pointerId);
   const move=ev=>{
    if(Math.abs(ev.clientX-start.x)+Math.abs(ev.clientY-start.y)>5){
     dragged=true;p.x=Math.max(0,Math.min(580,start.px+ev.clientX-start.x));p.y=Math.max(0,Math.min(270,start.py+ev.clientY-start.y));el.style.left=p.x+'px';el.style.top=p.y+'px';
    }
   };
   el.addEventListener('pointermove',move);
   el.addEventListener('pointerup',()=>{
    el.removeEventListener('pointermove',move);
    if(dragged){
     const collision=current().pages.some(other=>{
      if(other===p)return false;
      const otherEl=document.querySelector(`[data-node="${other.id}"]`);
      return p.x<other.x+196+12&&p.x+196+12>other.x&&p.y<other.y+otherEl.offsetHeight+12&&p.y+el.offsetHeight+12>other.y;
     });
     if(collision){p.x=start.px;p.y=start.py}
     render();if(collision)notify('此处会与其他节点重叠，已恢复原位');setTimeout(()=>dragged=false,0);
    }
   },{once:true});
  });
 });
}
focus=location.hash.slice(1)||null;render();
