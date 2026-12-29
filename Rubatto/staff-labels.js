const abbreviations=[
 [/\b(violin|violino|violine|violon)(s)?\b/i,"Vln."],[/\bviola(s)?\b/i,"Vla."],
 [/\b(cello|violoncello|violoncelli)(s)?\b/i,"Vc."],[/double bass|contrabass|violone/i,"Cb."],
 [/\b(piano|pianoforte|klavier|pno)\b/i,"Pno."],[/harpsichord|cembalo/i,"Hps."],
 [/flute|flauto/i,"Fl."],[/oboe/i,"Ob."],[/clarinet|clarinetto/i,"Cl."],[/bassoon|fagott/i,"Bsn."],
 [/horn|corno/i,"Hn."],[/trumpet|tromba/i,"Tpt."],[/trombone/i,"Trb."],[/timpani|pauke/i,"Timp."]
];
export function staffAbbr(name,explicit){
  const cleaned=String(explicit||"").trim();
  if(cleaned)return cleaned.slice(0,10);
  const text=String(name||"Part").trim();
  const match=abbreviations.find(([pattern])=>pattern.test(text));
  const number=text.match(/\b(?:I{1,3}|IV|[1-9])\b(?!.*\b(?:I{1,3}|IV|[1-9])\b)/)?.[0];
  return match?match[1]+(number?" "+number:""):text.slice(0,10);
}
