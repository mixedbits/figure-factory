// 100 x 100 a square. b: the body's parts; l: detail lines; s: seams a black piece shows between its parts; d: dots.
const foot="M21 89V86Q21 77 29 77H71Q79 77 79 86V89Z";
const FS="M29 77H71";
export const P={
 P:{b:["M42 49C42 62 37 70 31 77H69C63 70 58 62 58 49Z","M50 17A14.5 14.5 0 1 1 50 46A14.5 14.5 0 1 1 50 17Z","M37 44H63Q67 44 67 48T63 52H37Q33 52 33 48T37 44Z",foot],s:["M37 44H63","M41 52H59",FS]},
 R:{b:["M37 42H63L67 70H33Z","M26 16H38V25H45V16H55V25H62V16H74V34L65 43H35L26 34Z","M31 68H69Q73 68 73 72.5T69 77H31Q27 77 27 72.5T31 68Z",foot],s:["M35 43H65","M33 68H67",FS]},
 N:{b:["M30 77C30 65 47 61 50 48C45 52 40 53 36 57C32 62 25 62 21 57C17 52 21 46 25 40C27 30 32 24 40 20L40 8L51 17C70 20 79 37 78 57C77 66 74 71 73 77Z",foot],l:["M55 26C66 32 70 45 68 60","M27 55L31 51.5"],d:[[39,34,3.4]],s:[FS]},
 B:{b:["M41 60H59C59 67 64 72 69 77H31C36 72 41 67 41 60Z","M50 19C63 28 70 37 68 46C67 52 63 55 59 56H41C37 55 33 52 32 46C30 37 37 28 50 19Z","M50 8A6 6 0 1 1 50 20A6 6 0 1 1 50 8Z","M36 54H64Q68 54 68 58T64 62H36Q32 62 32 58T36 54Z",foot],l:["M58 27L48 41"],s:["M37 54H63","M41 62H59",FS]},
 Q:{b:["M35 62H65C65 68 68 72 72 77H28C32 72 35 68 35 62Z","M33 60L16 31L34 45L36 21L50 42L64 21L66 45L84 31L67 60Z","M16 24A5 5 0 1 1 16 34A5 5 0 1 1 16 24Z","M36 12.5A5 5 0 1 1 36 22.5A5 5 0 1 1 36 12.5Z","M64 12.5A5 5 0 1 1 64 22.5A5 5 0 1 1 64 12.5Z","M84 24A5 5 0 1 1 84 34A5 5 0 1 1 84 24Z","M32 57H68Q72 57 72 61T68 65H32Q28 65 28 61T32 57Z",foot],s:["M32 57H68","M35 65H65",FS]},
 K:{b:["M36 61H64C64 68 68 72 72 77H28C32 72 36 68 36 61Z","M46 5H54V11H61V19H54V30H46V19H39V11H46Z","M24 35Q50 21 76 35L66 58H34Z","M32 56H68Q72 56 72 60T68 64H32Q28 64 28 60T32 56Z",foot],l:["M31 42Q50 33 69 42"],s:["M34 56H66","M36 64H64",FS]},
};
const g=(p,a)=>`<g ${a}>`+p.map(d=>`<path d="${d}"/>`).join("")+`</g>`;
export const piece=(k,x,y,s,white,w)=>{const p=P[k],D="#1f2937",L=white?"#ffffff":"#f3f4f6",line=white?D:L,lw=white?w*.8:w*.65;
 return `<g transform="translate(${x} ${y}) scale(${s/100})" stroke-linejoin="round" stroke-linecap="round">`
 +g(p.b,`fill="${L}" stroke="${L}" stroke-width="${w*2}"`)+g(p.b,`fill="${white?L:D}" stroke="${D}" stroke-width="${w}"`)
 +g([...(p.l||[]),...(white?[]:p.s)],`fill="none" stroke="${line}" stroke-width="${lw}"`)
 +(p.d||[]).map(([a,b,r])=>`<circle cx="${a}" cy="${b}" r="${r}" fill="${line}"/>`).join("")+`</g>`};
