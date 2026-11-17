import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ResultsPanel, { RESULTS_PAGE_SIZE } from '../.test-build/src/ResultsPanel.js';
import { getPageHost } from '../.test-build/src/pageDisplay.js';
import { mutateWorkspace } from '../.test-build/src/workspace.js';
import { largeClosedWorkspace } from '../.test-build/tests/fixtures/large-closed.js';

test('historical empty and incomplete URLs can be displayed without throwing', () => {
  for (const url of ['', ' ', null, undefined]) assert.equal(getPageHost(url), '未记录网址');
  assert.equal(getPageHost('https://www.example.com/research'), 'example.com');
  for (const url of ['not a valid url', 'http://[', 'edge://newtab/', 'about:blank']) assert.doesNotThrow(() => getPageHost(url));
});

test('closed results render 2,200 historical records with invalid URLs as a bounded list', () => {
  const pages = Object.values(largeClosedWorkspace().pages).filter((page) => page.status === 'closed');
  const html = renderToStaticMarkup(createElement(ResultsPanel, { pages, selection: [], searching: false, onFit() {}, onFocus() {} }));
  assert.match(html, /未记录网址/);
  assert.match(html, /not a valid url/);
  assert.match(html, /2200/);
  assert.match(html, /下一页/);
  assert.equal((html.match(/<small>/g) ?? []).length, RESULTS_PAGE_SIZE);
  assert.doesNotMatch(html, /模拟历史网页 101</);
});

test('bulk cleanup of 2,200 closed records preserves five research records and twelve live pages', () => {
  const workspace = largeClosedWorkspace();
  const result = mutateWorkspace(workspace, { type: 'workspace:cleanup-closed' });
  assert.equal(result.removedCount, 2195);
  assert.equal(Object.keys(workspace.pages).length, 17);
  assert.equal(Object.values(workspace.pages).filter((page) => page.status === 'open').length, 12);
  for (const id of ['fixture_10', 'fixture_11', 'fixture_12', 'fixture_13', 'fixture_14']) assert.ok(workspace.pages[id]);
  assert.equal(workspace.undo.length, 1);
  mutateWorkspace(workspace, { type: 'workspace:undo' });
  assert.equal(Object.keys(workspace.pages).length, 2212);
  assert.equal(workspace.pages.fixture_0.url, '');
  assert.equal(workspace.pages.fixture_10.note, '需要保留的研究笔记');
});
