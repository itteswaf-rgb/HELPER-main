import {entries} from './guidance-library.mjs';

export function normalize(text) {
  return String(text ?? '').normalize('NFKC').toLowerCase()
    .replace(/[\u200b-\u200d\ufeff]/gu,'').replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim().replace(/\s+/gu,' ');
}
const filler = new Set(normalize('please help needed need me now urgent emergency চাই দরকার এখন সাহায্য প্লিজ please নম্বর').split(' '));
const whole = (query, phrase) => (' '+query+' ').includes(' '+phrase+' ');
export function matchGuidance(input, library = entries) {
  const query = normalize(input);
  if (!query || query.length > 240) return {suggestions:[]};
  const approved = library.filter(item => item.reviewStatus === 'approved');
  const exact = approved.filter(item => [...item.patterns.en,...item.patterns.bn,...item.keywords].some(p=>normalize(p)===query));
  if (exact.length === 1) return {entry:exact[0]};
  const candidates = [], confident = [];
  for (const entry of approved) {
    const phrases = entry.keywords.map(normalize).filter(p=>p && whole(query,p));
    if (!phrases.length) continue;
    candidates.push(entry);
    if (phrases.some(p=>(' '+query+' ').replace(' '+p+' ',' ').trim().split(' ').every(word=>filler.has(word)))) confident.push(entry);
  }
  const suggestions = [...new Set(candidates.map(item=>item.category))];
  if (suggestions.length===1 && confident.length===1) return {entry:confident[0]};
  return {suggestions};
}
