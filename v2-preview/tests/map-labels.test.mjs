import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nearestBoxPoint, placeMapLabels } from '../map-labels.mjs';

const item = (name, x, y, width, height = 22) => ({name, anchor:{x,y}, width, height});
const distance = (anchor, box) => {
  const { x, y } = nearestBoxPoint(anchor, box);
  return Math.hypot(x - anchor.x, y - anchor.y);
};
const hits = (a,b) => a.x < b.x+b.width && a.x+a.width > b.x && a.y < b.y+b.height && a.y+a.height > b.y;
const check = (laidOut, viewport) => {
  const boxes = laidOut.filter(({box}) => box);
  for (const [i, { item: own, box }] of boxes.entries()) {
    assert.ok(box.x >= 0 && box.y >= 0 && box.x+box.width <= viewport.width && box.y+box.height <= viewport.height);
    assert.ok(distance(own.anchor, box) <= 23, own.name + ' far from own anchor');
    for (const { item: other } of boxes.filter(({item}) => item!==own)) assert.ok(distance(own.anchor, box) <= distance(other.anchor, box) + .1, own.name + ' nearer wrong pin');
    for (const {box:other} of boxes.slice(i+1)) assert.equal(hits(box,other),false);
  }
  return boxes;
};

test('narrow overnight corridor keeps each label next to its own anchor', () => {
  const viewport = {width:295,height:258};
  const items = [item('Bar',130,236,30),item('Beograd centar',187,92,102),item('Subotica',154,22,61)];
  const result = check(placeMapLabels(items,viewport,{markerRadius:7}),viewport);
  assert.equal(result.length,3);
  assert.ok(result.every(({item,box})=>distance(item.anchor,box)<12));
});

test('long station names remain visible near opposite viewport edges', () => {
  const viewport = {width:294,height:260};
  const items = [item('Budapest-Nyugati',2,2,120),item('Beograd centar',291,255,120),item('Szeged',140,153,65)];
  assert.equal(check(placeMapLabels(items,viewport,{markerRadius:7}),viewport).length,3);
});

test('densely packed landmarks may omit text rather than misassociate it', () => {
  const viewport = {width:140,height:105};
  const items = Array.from({length:6},(_,i)=>item(String(i),65+i,55,92));
  const result = placeMapLabels(items,viewport,{omitCrowded:true});
  assert.ok(check(result,viewport).length<items.length);
  assert.ok(result.every(({box})=>box!==null));
});
