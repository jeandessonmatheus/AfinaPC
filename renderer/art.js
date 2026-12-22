'use strict';
/* Ilustrações próprias do AfinaPC (SVG embutido, sem imagens externas). */
window.ART = {
  logo: `<svg viewBox="0 0 96 76" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>
<linearGradient id="lgA" x1="0" y1="1" x2=".7" y2="0"><stop offset="0" stop-color="#7100FF"/><stop offset=".55" stop-color="#A020F0"/><stop offset="1" stop-color="#f0b8ff"/></linearGradient>
<linearGradient id="lgB" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e9a3ff"/><stop offset="1" stop-color="#7100FF"/></linearGradient></defs>
<path d="M38 6 Q48 -4 56 7 L30 58 Q24 70 11 70 H4 Z" fill="url(#lgA)"/><path d="M56 7 L92 70 H76 Q69 70 65 63 L44 27 Z" fill="url(#lgB)"/><path d="M41 46 H57 L66 63 H33 Z" fill="#7100FF" opacity=".55"/></svg>`,

  rocket: `<svg viewBox="0 0 320 160" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>
<linearGradient id="rkb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#cdb4ff"/></linearGradient>
<linearGradient id="rkt" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#7100FF" stop-opacity="0"/><stop offset=".7" stop-color="#A020F0" stop-opacity=".6"/><stop offset="1" stop-color="#00C8FF" stop-opacity=".9"/></linearGradient></defs>
<path d="M-10 160 C 80 150, 150 118, 206 76 L 222 94 C 168 132, 96 160, -10 168 Z" fill="url(#rkt)"/>
<g transform="translate(244 56) rotate(45)">
<path d="M-12 14 L-28 40 L-11 35 Z" fill="#7100FF"/><path d="M12 14 L28 40 L11 35 Z" fill="#7100FF"/>
<path d="M0 -52 C 20 -30 19 22 12 36 L -12 36 C -19 22 -20 -30 0 -52 Z" fill="url(#rkb)"/>
<path d="M0 -52 C 9 -42 13 -32 15 -22 L -15 -22 C -13 -32 -9 -42 0 -52 Z" fill="#A020F0"/>
<circle cx="0" cy="-6" r="8.5" fill="#120a35" stroke="#00C8FF" stroke-width="3"/>
<path d="M-8 37 Q0 66 8 37 Z" fill="#FF9D24"/><path d="M-4 37 Q0 54 4 37 Z" fill="#fff4d6"/></g></svg>`,

  chip: `<svg viewBox="0 0 160 150" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>
<linearGradient id="chT" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6fdcff"/><stop offset=".5" stop-color="#3d7bff"/><stop offset="1" stop-color="#7100FF"/></linearGradient>
<linearGradient id="chL" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a1a78"/><stop offset="1" stop-color="#120a35"/></linearGradient>
<linearGradient id="chR" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#40209c"/><stop offset="1" stop-color="#1a0f4c"/></linearGradient>
<radialGradient id="chG"><stop offset="0" stop-color="#7100FF" stop-opacity=".7"/><stop offset="1" stop-color="#7100FF" stop-opacity="0"/></radialGradient></defs>
<ellipse cx="80" cy="104" rx="78" ry="40" fill="url(#chG)"/>
<path d="M80 60 L150 98 L80 136 L10 98 Z" fill="none" stroke="#A020F0" stroke-width="1.5" opacity=".75"/>
<path d="M22 88 V101 L80 132 V119 Z" fill="url(#chL)"/><path d="M138 88 V101 L80 132 V119 Z" fill="url(#chR)"/>
<path d="M80 57 L138 88 L80 119 L22 88 Z" fill="#1b1258" stroke="#8f5bff" stroke-width="1.2"/>
<g stroke="#00C8FF" stroke-width="2" opacity=".85"><path d="M32 97v7M42 102v7M52 107v7M62 113v7M72 118v7M128 97v7M118 102v7M108 107v7M98 113v7M88 118v7"/></g>
<path d="M42 70 V82 L80 103 V91 Z" fill="url(#chL)"/><path d="M118 70 V82 L80 103 V91 Z" fill="url(#chR)"/>
<path d="M80 49 L118 70 L80 91 L42 70 Z" fill="url(#chT)" stroke="#bfefff" stroke-width="1.2"/>
<path d="M80 58 L102 70 L80 82 L58 70 Z" fill="#d8f6ff" opacity=".55"/>
<g stroke="#A020F0" stroke-width="1.5" stroke-linecap="round" opacity=".8"><path d="M34 62V34M50 50V22M66 42V12M94 42V16M110 50V26M126 62V38"/></g></svg>`,

  tower: `<svg viewBox="0 0 250 170" preserveAspectRatio="xMidYMax meet" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>
<radialGradient id="twG"><stop offset="0" stop-color="#A020F0" stop-opacity=".75"/><stop offset="1" stop-color="#7100FF" stop-opacity="0"/></radialGradient>
<linearGradient id="twS" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#241257"/><stop offset="1" stop-color="#0b0824"/></linearGradient>
<linearGradient id="twF" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1147"/><stop offset="1" stop-color="#090718"/></linearGradient>
<linearGradient id="twR" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d052ff"/><stop offset="1" stop-color="#00C8FF"/></linearGradient></defs>
<ellipse cx="125" cy="92" rx="125" ry="86" fill="url(#twG)"/>
<path d="M62 24 L156 8 V166 L62 156 Z" fill="url(#twS)" stroke="#7a4dff" stroke-width="1.5"/>
<path d="M156 8 L198 24 V156 L156 166 Z" fill="url(#twF)" stroke="#7a4dff" stroke-width="1.5"/>
<path d="M70 32 L148 19 V154 L70 147 Z" fill="#080817" opacity=".72" stroke="#A020F0" stroke-width=".8"/>
<g fill="none" stroke="url(#twR)" stroke-width="3"><circle cx="93" cy="54" r="13"/><circle cx="127" cy="50" r="14"/></g>
<g fill="none" stroke="#00C8FF" stroke-width="1" opacity=".7"><circle cx="93" cy="54" r="6"/><circle cx="127" cy="50" r="6.5"/><path d="M93 41v26M80 54h26M127 36v28M113 50h28"/></g>
<path d="M78 84 L140 80 V98 L78 100 Z" fill="#1c1250" stroke="#d052ff" stroke-width="1.2"/><path d="M84 92 L134 89.500" stroke="#00C8FF" stroke-width="2"/>
<path d="M78 112 L140 111 V142 L78 138 Z" fill="#120b38" stroke="#5a35c9" stroke-width="1"/>
<path d="M160 16 V160" stroke="#d052ff" stroke-width="3"/>
<g fill="none" stroke="url(#twR)" stroke-width="3"><ellipse cx="180" cy="48" rx="12" ry="17"/><ellipse cx="180" cy="90" rx="12" ry="17"/><ellipse cx="180" cy="131" rx="12" ry="16"/></g>
<g fill="#2b1a78"><ellipse cx="180" cy="48" rx="4" ry="6"/><ellipse cx="180" cy="90" rx="4" ry="6"/><ellipse cx="180" cy="131" rx="4" ry="6"/></g>
<g><rect x="18" y="112" width="26" height="48" rx="4" fill="url(#twS)" stroke="#5a35c9"/><circle cx="31" cy="143" r="8" fill="none" stroke="#A020F0" stroke-width="2"/><circle cx="31" cy="124" r="4" fill="none" stroke="#00C8FF" stroke-width="1.5"/>
<rect x="212" y="114" width="26" height="46" rx="4" fill="url(#twS)" stroke="#5a35c9"/><circle cx="225" cy="144" r="8" fill="none" stroke="#A020F0" stroke-width="2"/><circle cx="225" cy="126" r="4" fill="none" stroke="#00C8FF" stroke-width="1.5"/></g></svg>`,
};
