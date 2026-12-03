import test from 'node:test';
import assert from 'node:assert/strict';
import {entries,actions,categories} from '../public/guidance-library.mjs';
import {matchGuidance} from '../public/guidance-match.mjs';
test('all bilingual canonical questions select their reviewed entry',()=>{
  assert.equal(new Set(entries.map(e=>e.id)).size,40);
  for(const category of Object.keys(categories))assert.equal(entries.filter(e=>e.category===category).length,5);
  for(const e of entries){
    assert.ok(e.source && e.reviewer && e.lastReviewed && actions[e.action]);
    for(const lang of ['en','bn']){
      assert.ok(e.answer[lang]);
      assert.equal(matchGuidance(e.patterns[lang][0]).entry?.id,e.id);
    }
  }
});
test('normalization, mixed language, misspellings and urgent guidance',()=>{
  for(const input of ['  AMBULENCE?!  ','ambulance চাই','এম্বুলেন্স']){
    assert.equal(matchGuidance(input).entry.action,'call');
  }
  assert.equal(matchGuidance('reciept').entry.action,'track');
});
test('ambiguous, empty, unrelated, private and unapproved requests',()=>{
  for(const q of ['','  ','buy a ticket','show my neighbour’s private tip','what medicine treats fire burns','fire and flood','x'.repeat(241)]){
    assert.equal(matchGuidance(q).entry,undefined);
  }
  assert.deepEqual(matchGuidance('fire and flood').suggestions.sort(),['fire','flood']);
  assert.equal(matchGuidance('fire',[{...entries[5],reviewStatus:'draft'}]).entry,undefined);
});
