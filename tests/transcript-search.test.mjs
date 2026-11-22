import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexTranscript, matchTranscript } from '../src/transcript-search.js';
import { seekVideo } from '../src/youtube.js';

const track = (...lines) => indexTranscript(lines.map((text, i) => ({ text, startMs: i * 1000 })));

test('Japanese phrase crossing cue boundaries keeps each matching original row', () => {
  const index = track('はじめに', 'ここは試', '験に', '出ます', '次へ');
  const result = matchTranscript(index, '試験に出ます');
  assert.equal(result.count, 1);
  assert.deepEqual([...result.hits], [1, 2, 3]);
});

test('English cue boundaries separate words; width, case, and whitespace are normalized', () => {
  const index = track('Read the', 'ＦＵＬＬ', 'Transcript.', 'Full transcript.');
  const result = matchTranscript(index, ' full  TRANSCRIPT. ');
  assert.deepEqual([...result.hits], [1, 2, 3]);
  assert.equal(result.count, 2);
  assert.equal(matchTranscript(index, 'thefull').count, 0);
});

test('literal, missing, blank and repeated queries do not mutate the original cues', () => {
  const cues = Object.freeze([Object.freeze({text:'[A]+  [a]+ <b>',startMs:0})]);
  const index = indexTranscript(cues);
  assert.equal(matchTranscript(index, '［a］+').count, 2);
  assert.equal(matchTranscript(index, '.*').count, 0);
  assert.equal(matchTranscript(index, '  '), null);
  assert.equal(cues[0].text, '[A]+  [a]+ <b>');
});

test('timestamps seek the matching video only, including after same-tab navigation', async t => {
  const id = 'example';
  const seeks = [];
  let playing = id;
  const fakePlayer = {getVideoData: () => ({video_id:playing}),seekTo: s => seeks.push(s)};
  const previous = Object.fromEntries(['chrome','document','location'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
  t.after(()=>{ for(const [k,descriptor] of Object.entries(previous)) {
    if(descriptor) Object.defineProperty(globalThis,k,descriptor); else delete globalThis[k];
  }});
  globalThis.chrome = { scripting: { executeScript: async ({func,args}) => [{result:func(...args)}] } };
  globalThis.document = {getElementById: () => fakePlayer};
  globalThis.location = {href:'https://www.youtube.com/watch?v=example'};
  assert.equal(await seekVideo(3,12500,id),true);
  globalThis.location.href = 'https://www.youtube.com/watch?v=next';
  assert.equal(await seekVideo(3,12500,id),false);
  globalThis.location.href = 'https://www.youtube.com/shorts/example';
  playing = 'old';
  assert.equal(await seekVideo(3,12500,id),false);
  assert.deepEqual(seeks,[12.5]);
});
