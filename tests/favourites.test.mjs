// ISM-04 — saved journeys: storage list is the only source of truth (fixes R6)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toggleFavourite, isFavourite, journeyKey } from '../js/utils/stateMachines.js';

const j = { from: 'ADH', to: 'CCG', line: 'western' };

test('toggle adds then removes', () => {
  const a = toggleFavourite([], j, 1);
  assert.equal(a.saved, true); assert.equal(a.list.length, 1);
  const b = toggleFavourite(a.list, j);
  assert.equal(b.saved, false); assert.equal(b.list.length, 0);
});

test('R6 sequence: two cards for one journey always agree with storage', () => {
  // card A save → card B (same journey) toggle → card A toggle: each reads storage
  let list = [];
  ({ list } = toggleFavourite(list, j));            // A: save
  assert.equal(isFavourite(list, j), true);         // B now shows saved too
  ({ list } = toggleFavourite(list, j));            // B: unsave
  ({ list } = toggleFavourite(list, j));            // A: save again
  assert.equal(list.length, 1);
  assert.equal(isFavourite(list, j), true);
});

test('journeys differing in any field are distinct', () => {
  const list = toggleFavourite([], j).list;
  assert.equal(isFavourite(list, { ...j, line: 'harbour' }), false);
  assert.equal(journeyKey(j), 'ADH|CCG|western');
});
