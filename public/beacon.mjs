// Positions in the street scene follow the original painting, including when it is cropped.
function wheel(x) {
  return `<g transform="translate(${x} 65)"><circle r="17" fill="#f1dfb7" stroke="#223e34" stroke-width="4"/>
    <g class="spokes" stroke="#53685a" stroke-width="1.5"><path d="M-16 0h32M0-16v32M-11-11l22 22M11-11l-22 22"/></g>
    <circle r="3" fill="#294737"/></g>`;
}
function pedestrian(shirt, trousers, wrap) {
  return `<svg viewBox="0 0 40 85" focusable="false">
    <ellipse cx="23" cy="80" rx="14" ry="2.4" fill="#243b2e70"/>
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path class="stride back" d="M19 48l-3 15 5 14h5" stroke="${trousers}" stroke-width="6"/>
    <path class="stride" d="M21 48l3 16-7 13h5" stroke="${trousers}" stroke-width="6"/>
    <g class="step"><path d="M16 25q6-4 10 2l3 25H12z" fill="${shirt}"/>
    ${wrap ? '<path d="M16 24l11 6 -2 5 -12-6z" fill="#f6cd8a"/>' : ''}
    <circle cx="21" cy="16" r="7" fill="#a86543"/><path d="M14 17q-3-13 8-12 9 0 8 9l-6-3-3 4-6-1z" fill="#23382f"/>
    <path class="stride arm" d="M19 29l-2 12 8 6" stroke="#ab6c4b" stroke-width="4"/></g></g></svg>`;
}
const streetArt = `
 <span class="cloud cloud-far"></span><span class="cloud cloud-near"></span>
 <svg class="street-flag" viewBox="192 22 58 104" focusable="false">
 <defs><filter id="street-ink" color-interpolation-filters="sRGB">
   <feColorMatrix type="matrix" values=".67 .15 .04 0 .02  .12 .72 .09 0 .02  .08 .18 .52 0 .02  0 0 0 1 0"/>
 </filter></defs>
 <path d="M198 122V30" stroke="#635a45" stroke-width="2.5"/>
 <circle cx="198" cy="29" r="2" fill="#dfb35e"/>
 <g class="flag-cloth"><path fill="#006a4e" d="M199 32q11 -5 22 0t22 -1v23q-11 6 -22 1t-22 0z">
 <animate attributeName="d" dur="2.8s" repeatCount="indefinite" values="M199 32q11 -5 22 0t22 -1v23q-11 6 -22 1t-22 0z;M199 32q11 5 22 0t21 3v23q-10 -4 -21 -3t-22 0z;M199 32q11 -5 22 0t22 -1v23q-11 6 -22 1t-22 0z"/></path>
 <ellipse cx="218" cy="43" rx="7" ry="7" fill="#f42a41"><animate attributeName="cy" values="42;45;42" dur="2.8s" repeatCount="indefinite"/></ellipse></g>
 </svg>
 <div class="walker walker-far">${pedestrian('#f3be56','#553c35',true)}</div>
 <div class="walker walker-near">${pedestrian('#3f8792','#22483f',false)}</div>
 <svg class="rickshaw" viewBox="0 0 150 87" focusable="false">
 <ellipse cx="79" cy="82" rx="64" ry="3.2" fill="#243b2e70"/>
 ${wheel(32)}${wheel(121)}
 <g stroke-linecap="round" stroke-linejoin="round">
 <path d="M32 63l37-7 22 10 19-27 11 26M66 56l16-19 9 29" stroke="#216752" stroke-width="4" fill="none"/>
 <path d="M10 43l44 1 9 10-42 8z" fill="#bd422e" stroke="#733927" stroke-width="2"/>
 <path d="M16 41l-1-19M52 43l-4-21" stroke="#765239" stroke-width="3"/>
 <path d="M4 26Q9-2 33 3q16 1 23 23l-9 4-5-4-6 4-6-4-6 4-6-4-6 4z" fill="#d54d3b" stroke="#784335" stroke-width="2"/>
 <path d="M10 20q20-12 40 0M18 17q3-9 10-12m8 0q7 7 9 12" fill="none" stroke="#f3c46f" stroke-width="2.2"/>
 <path d="M15 41h29l4 5H14z" fill="#f2b954"/><path d="M20 50l8 4 8-5 8 3 8-4" fill="none" stroke="#ffd788" stroke-width="2"/>
 <path d="M75 38h13m16-5h8l-2 6" stroke="#283f36" stroke-width="3" fill="none"/>
 <path class="pedal" d="M81 38l13 11-7 12 6 1" fill="none" stroke="#463e37" stroke-width="5"/>
 <path d="M80 36l-2 14 9 11" fill="none" stroke="#655141" stroke-width="4"/>
 <path d="M76 36q0-13 11-22l7 5-8 19z" fill="#e4ab48"/>
 <path d="M90 21l5 10 12 2" fill="none" stroke="#a76845" stroke-width="4"/>
 <circle cx="91" cy="11" r="6" fill="#ab6c47"/><path d="M85 11q-1-11 9-7l4 4-9-1z" fill="#23473c"/>
 </g></svg>
 <div class="breeze"><i></i><i></i><i></i></div>`;
function decorate() {
  for (const hero of document.querySelectorAll('.hero:not([data-beacon])')) {
    hero.dataset.beacon = '';
    const sculpture = document.createElement('div');
    sculpture.className = 'beacon';
    sculpture.setAttribute('aria-hidden', 'true');
    sculpture.innerHTML = '<div class="beacon-world">' + streetArt + '</div>';
    hero.append(sculpture);
  }
}
decorate();
const view = document.getElementById('view');
if (view) new MutationObserver(decorate).observe(view, {childList:true});
