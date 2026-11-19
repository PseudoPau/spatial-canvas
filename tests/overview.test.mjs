import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Overview from '../.test-build/src/ExplorationOverview.js';
import { emptyWorkspace } from '../.test-build/src/types.js';
import { largeClosedWorkspace } from '../.test-build/tests/fixtures/large-closed.js';
import { ensureDrills } from '../.test-build/src/drills.js';
const render = (workspace, query='') => renderToStaticMarkup(createElement(Overview, {workspace,query,onOpen(){},onCreate(){},onShowCanvas(){}}));
test('overview does not render thousands of historical page nodes', () => {
  const w=largeClosedWorkspace(); ensureDrills(w);
  const html=render(w);
  assert.match(html,/历史探索/); assert.doesNotMatch(html,/page-card|react-flow|模拟历史网页 100</);
  assert.ok((html.match(/class="exploration-card /g)||[]).length<=30);
});
test('new questions stay active and summaries are bounded and searchable', () => {
  const w=emptyWorkspace('granted');
  for(let i=0;i<45;i++) w.drills['d'+i]={id:'d'+i,question:'问题'+i,summary:'',archived:false,createdAt:i,updatedAt:i};
  assert.equal((render(w).match(/class="exploration-card /g)||[]).length,30);
  assert.match(render(w),/再显示 30 条/);
  assert.equal((render(w,'问题44').match(/class="exploration-card /g)||[]).length,1);
});
