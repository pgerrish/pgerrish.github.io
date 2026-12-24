// Conservative lexical repair only. Never fetch DTDs or expand custom entities.
const predefined=new Set(['amp','lt','gt','apos','quot']);
const named=Object.freeze({
  nbsp:160,ensp:8194,emsp:8195,thinsp:8201,hairsp:8202,shy:173,
  sharp:9839,flat:9837,natural:9838,musicsharp:9839,musicflat:9837,musicnatural:9838,
  dsharp:119082,dflat:119083, doublesharp:119082,doubleflat:119083,
  lsquo:8216,rsquo:8217,ldquo:8220,rdquo:8221,ndash:8211,mdash:8212,hellip:8230,
  middot:183,bullet:8226,deg:176,copy:169,reg:174,trade:8482,
  laquo:171,raquo:187,times:215,divide:247,minus:8722,plusmn:177,
  eacute:233,Eacute:201,egrave:232,Egrave:200,ecirc:234,Ecirc:202,euml:235,Euml:203,
  aacute:225,Aacute:193,agrave:224,Agrave:192,acirc:226,Acirc:194,auml:228,Auml:196,
  oacute:243,Oacute:211,ograve:242,Ograve:210,ocirc:244,Ocirc:212,ouml:246,Ouml:214,
  uacute:250,Uacute:218,ugrave:249,Ugrave:217,ucirc:251,Ucirc:219,uuml:252,Uuml:220,
  iacute:237,Iacute:205,igrave:236,Igrave:204,icirc:238,Icirc:206,iuml:239,Iuml:207,
  ntilde:241,Ntilde:209,ccedil:231,Ccedil:199,szlig:223,aelig:230,AElig:198,
  oelig:339,OElig:338,aring:229,Aring:197,oslash:248,Oslash:216
});
export function repairMusicXML(xml){
  let changes=0;const unknown=new Set();
  // Skip comments, CDATA, processing instructions and the DOCTYPE. Preserve
  // numeric character references and the five built-in XML entities unchanged.
  const repaired=xml.replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^"'[\]>]|"[^"]*"|'[^']*'|\[[\s\S]*?\])*>|&(?:#(?:[0-9]+|x[0-9a-fA-F]+);|[A-Za-z_][\w.:-]*;)?/g,token=>{
    if(token[0]!=='&'||token.startsWith('&#'))return token;
    const name=token.slice(1,-1);
    if(predefined.has(name))return token;
    changes++;
    if(Object.hasOwn(named,name))return '&#'+named[name]+';';
    if(token==='&')return '&amp;';
    unknown.add(name);
    return '&amp;'+token.slice(1);
  });
  return {xml:repaired,changes,unknown:[...unknown]};
}
