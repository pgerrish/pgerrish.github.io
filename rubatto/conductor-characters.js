// Original SVG character rigs, sharing the conductor's animated joint names.
// The artwork is separate from timing, score analysis, preferences and audio.
export const conductorCharacters=Object.freeze([
  Object.freeze({id:"maestro",label:"Original maestro",eyeRx:5,eyeRy:1}),
  Object.freeze({id:"tall",label:"Tall maestro",eyeRx:4.8,eyeRy:1.06}),
  Object.freeze({id:"woman",label:"Woman conductor",eyeRx:5.3,eyeRy:1.18}),
  Object.freeze({id:"homer",label:"Homer Simpson",eyeRx:8.8,eyeRy:2.45}),
  Object.freeze({id:"snoopy",label:"Snoopy",eyeRx:1.5,eyeRy:.85,paw:true})
]);
export const characterFor=id=>conductorCharacters.find(c=>c.id===id)??conductorCharacters[0];

const bow=`<path d="M101 83L91 77Q88 76 89 82L90 91Q91 93 101 86L105 86Q115 93 117 91L118 80Q118 76 115 78L105 83Z" fill="url(#vc-tie)" stroke="#103879" stroke-width="1.5"/><rect x="100" y="81" width="6" height="7" rx="2" fill="#2278dc" stroke="#123f83" stroke-width=".8"/>`;
const bodyBow=(neck,outline,broad=false)=>`<g data-vc="body">
 <path d="${broad?"M92 76Q77 75 69 87L64 111Q57 128 65 144Q82 153 101 141Q123 153 143 144Q151 126 138 106L138 88Q127 78 115 76Z":"M93 76Q80 78 70 86L76 112L76 141Q87 146 96 143L103 137L113 145Q126 147 132 141L130 112L137 88Q128 79 115 77Z"}" fill="url(#vc-coat)" stroke="#090a0d" stroke-width="2"/>
 <path d="M90 78L102 124L118 78Z" fill="#fffdf6" stroke="#b5bac2" stroke-width="1.1"/>
 <path d="M91 78L81 85L93 98L87 103L102 128L97 99Z M116 78L128 86L115 98L122 104L103 128L109 98Z" fill="url(#vc-lapel)" stroke="#101116" stroke-width="1.3"/>
 <circle cx="103" cy="106" r="1.35" fill="#24252a"/><circle cx="103" cy="115" r="1.35" fill="#24252a"/><circle cx="103" cy="128" r="2" fill="#777982"/>
 <path d="M95 76V66H112V76Q103 82 95 76" fill="${neck}" stroke="${outline}" stroke-width="1.2"/>
 ${bow}
 <path d="M85 127L94 126M117 127L128 128M121 101L130 101" fill="none" stroke="#5d5f67" stroke-width="1.4"/>
 </g>`;
const features=({brow="#312721",browWidth=3.8,eye="#fff8ef",eyeOutline="#513728",pupil="#201915",pupilR=2,rx=5,ry=2.8,nose,mouth="#763b34",mouthLine="#623225",detail=""})=>`
 <g data-vc="features">
 <path data-vc="brow-left" d="M89 43Q94 41 99 43" fill="none" stroke="${brow}" stroke-width="${browWidth}"/>
 <path data-vc="brow-right" d="M109 43Q115 41 120 43" fill="none" stroke="${brow}" stroke-width="${browWidth}"/>
 <ellipse data-vc="eye-left" cx="94" cy="49" rx="${rx}" ry="${ry}" fill="${eye}" stroke="${eyeOutline}" stroke-width=".85"/>
 <ellipse data-vc="eye-right" cx="115" cy="49" rx="${rx}" ry="${ry}" fill="${eye}" stroke="${eyeOutline}" stroke-width=".85"/>
 <circle data-vc="pupil-left" cx="94" cy="49" r="${pupilR}" fill="${pupil}"/><circle data-vc="pupil-right" cx="115" cy="49" r="${pupilR}" fill="${pupil}"/>
 ${nose}
 <path data-vc="mouth" d="M96 64Q103 63 111 64Q104 66 96 64Z" fill="${mouth}" stroke="${mouthLine}" stroke-width="1.2"/>
 ${detail}
 </g>`;
const ears=(fill,stroke)=>`<ellipse data-vc="ear-left" cx="83" cy="53" rx="5.2" ry="7" fill="${fill}" stroke="${stroke}" stroke-width="1.35"/><ellipse data-vc="ear-right" cx="124" cy="53" rx="5.2" ry="7" fill="${fill}" stroke="${stroke}" stroke-width="1.35"/>`;

const tallHead=`<g data-vc="head">
 <path d="M80 35Q75 15 90 8Q110 0 125 14Q135 23 131 48L134 78Q122 88 115 76L88 79Q75 87 72 76Q82 52 80 35Z" fill="#17171d" stroke="#07080b" stroke-width="2"/>
 <path d="M79 39Q83 18 101 16Q124 16 128 36L125 58Q120 76 104 81Q91 77 85 62Z" fill="#e7ba91" stroke="#69432e" stroke-width="1.8"/>
 ${ears("#dcaa83","#70472e")}
 <path d="M80 43Q75 25 82 16Q91 5 106 9Q125 6 130 23L125 42L121 27Q110 24 105 18Q95 27 85 32L84 44Z" fill="#111217" stroke="#07080b" stroke-width="1.8"/>
 <path d="M84 17Q95 9 106 12M113 13Q125 20 125 30M77 54L77 73M128 54L129 72" stroke="#4a4c56" stroke-width="1.5" fill="none"/>
 ${features({brow:"#17171a",browWidth:4.9,eye:"#fff5e7",pupil:"#292221",nose:'<path d="M104 47Q101 52 100 58Q104 62 110 58" fill="none" stroke="#87543b" stroke-width="1.45"/>',detail:'<path d="M99 73Q105 75 111 72" fill="none" stroke="#a57458" stroke-width="1.2"/>'})}
 </g>`;
const womanBody=`<g data-vc="body">
 <path d="M99 69L96 78Q82 78 70 86L76 96Q85 103 91 108L87 121Q78 139 76 158Q98 166 130 158Q129 138 119 120L115 108Q125 100 137 88Q126 78 111 78L110 69Z" fill="#ebc0a2" stroke="#6d4233" stroke-width="1.4"/>
 <path d="M91 79Q102 91 115 79L127 83L136 89L124 99L118 95L115 113Q126 136 136 158Q103 166 69 158Q79 137 90 113L88 95L80 100L70 88L83 81Z" fill="#191a21" stroke="#08090e" stroke-width="2"/>
 <path d="M91 112Q102 116 116 112L119 118Q104 121 88 117Z" fill="#174c98" stroke="#0a2d62" stroke-width="1"/>
 <path d="M92 120L84 156M104 120L103 160M115 120L125 156" stroke="#43444f" stroke-width="1.6" fill="none"/>
 <path d="M94 80Q103 86 113 80" stroke="#d6c1a6" stroke-width="1.6" fill="none"/><circle cx="103" cy="85" r="1.8" fill="#71b0f6"/>
 </g>`;
const womanHead=`<g data-vc="head">
 <path d="M77 37Q73 17 89 9Q104 2 120 10Q137 18 131 43L137 69Q129 86 112 77L89 79Q73 85 70 71Q77 60 77 37Z" fill="#60341d" stroke="#311d17" stroke-width="2"/>
 ${ears("#e4b18e","#8e5d45")}
 <path d="M83 40Q81 20 103 17Q126 20 126 40L124 57Q119 72 104 76Q90 72 84 56Z" fill="#f0c8a9" stroke="#895239" stroke-width="1.6"/>
 <path d="M81 44Q73 32 81 16Q90 8 103 8Q122 4 131 22Q133 31 125 41L119 31Q102 29 97 20Q93 30 85 35L84 45Z" fill="#704029" stroke="#382015" stroke-width="1.7"/>
 <path d="M84 21Q91 11 103 12M106 12Q122 12 127 24M75 56Q73 70 82 73M129 52Q135 65 129 72" stroke="#ad7150" stroke-width="2" fill="none"/>
 <circle cx="82" cy="62" r="2.3" fill="#d2b879" stroke="#936b30" stroke-width=".8"/><circle cx="125" cy="62" r="2.3" fill="#d2b879" stroke="#936b30" stroke-width=".8"/>
 ${features({brow:"#57372c",browWidth:2.3,eye:"#fffaf4",eyeOutline:"#58362d",pupil:"#2077ca",pupilR:2.6,rx:5.3,ry:3.2,nose:'<path d="M103 49L101 56Q104 58 108 56" fill="none" stroke="#a66e57" stroke-width="1.25"/>',mouth:"#aa4750",mouthLine:"#8a3540",detail:'<path d="M88 46L86 44M120 46L122 44" stroke="#362523" stroke-width="1.15"/><path d="M89 58Q92 60 95 59M115 59Q118 60 120 58" stroke="#e0998c" opacity=".7" fill="none" stroke-width="1.5"/>'})}
 </g>`;
const homerHead=`<g data-vc="head">
 <path d="M79 46Q75 35 77 24Q81 7 105 7Q132 6 134 29L132 46Q140 49 134 57L130 66Q126 79 106 81Q86 78 80 65L78 56Z" fill="#ffd52e" stroke="#3e2b08" stroke-width="2"/>
 ${ears("#ffd52e","#3e2b08")}
 <path d="M87 55Q91 51 102 54Q114 50 124 56Q132 63 125 74Q113 83 99 78Q88 75 86 65Z" fill="#d9a76b" stroke="#6b4b27" stroke-width="1.5"/>
 <path d="M88 10Q86 1 99 4M100 8Q102 -1 115 4M125 33L130 28L128 40L134 32" fill="none" stroke="#302611" stroke-width="1.9"/>
 ${features({brow:"#4b330b",browWidth:.8,eye:"#fff",eyeOutline:"#30280f",pupil:"#1b1b1b",pupilR:1.9,rx:8.8,ry:7.2,nose:'<path d="M104 48Q111 48 113 53Q112 57 104 56Q100 56 101 53" fill="#ffd52e" stroke="#3e2b08" stroke-width="1.6"/>',mouth:"#652c25",mouthLine:"#42280f",detail:'<path d="M94 71Q104 74 115 71" stroke="#78513c" fill="none" stroke-width="1.2"/>'})}
 </g>`;
const snoopyBody=`<g data-vc="body">
 <path d="M96 73Q76 79 72 89Q73 101 83 105Q77 116 77 134Q82 144 102 145Q123 144 132 136Q133 120 124 104Q135 101 137 89Q129 79 113 73Z" fill="#fffdf8" stroke="#17171c" stroke-width="2.5"/>
 <path d="M126 121Q139 120 146 112Q148 120 137 129L129 134" fill="#fffdf8" stroke="#17171c" stroke-width="2.2"/>
 <path d="M116 121Q130 116 131 128Q132 137 122 139Q114 137 116 121Z" fill="#202126"/>
 <path d="M90 80Q104 86 117 80" stroke="#202126" stroke-width="4" fill="none"/>
 ${bow}
 </g>`;
const snoopyHead=`<g data-vc="head">
 <path data-vc="ear-left" d="M78 25Q63 27 64 46L62 67Q61 83 73 87Q87 88 88 74L89 34Z" fill="#16171c" stroke="#08090c" stroke-width="2"/>
 <path data-vc="ear-right" d="M129 25Q145 29 144 47L147 70Q148 86 135 88Q120 88 120 66L120 34Z" fill="#16171c" stroke="#08090c" stroke-width="2"/>
 <path data-vc="dog-head" d="M83 35Q79 19 88 12Q100 4 117 10Q132 16 129 34Q141 42 140 54Q140 69 125 74Q107 83 87 74Q69 71 70 54Q68 43 83 35Z" fill="#fffefb" stroke="#15161a" stroke-width="2.7"/>
 <path d="M83 32Q83 18 91 14" fill="none" stroke="#e2e3e7" stroke-width="2"/>
 ${features({brow:"#222329",browWidth:1.2,eye:"#18191d",eyeOutline:"#18191d",pupil:"#18191d",pupilR:1,rx:1.5,ry:2.8,nose:'<g data-vc="dog-nose"><ellipse cx="104" cy="56" rx="10.8" ry="7.2" fill="#111218" stroke="#08090c" stroke-width="1.1"/><ellipse cx="101" cy="53.6" rx="2.8" ry="1.2" fill="#71737c"/></g>',mouth:"#25252a",mouthLine:"#202126",detail:'<path d="M89 64Q97 70 104 66" fill="none" stroke="#222329" stroke-width="1.8"/><path d="M116 64Q122 65 125 61" stroke="#222329" fill="none" stroke-width="1.3"/>'})}
 </g>`;

const block=(base,part,replacement)=>base.replace(new RegExp('<g data-vc="'+part+'">[\\s\\S]*?\\n  </g>'),replacement);
const colors=(base,palette)=>{for(const [old,color] of Object.entries(palette))base=base.replaceAll(old,color);return base};
const rig=(base,sx,sy)=>base.replace('<g filter="url(#vc-shadow)"','<g data-vc-rig="true" transform="translate(103 173) scale('+sx+' '+sy+') translate(-103 -173)" filter="url(#vc-shadow)"');
export function conductorArt(base,id){
 const character=characterFor(id).id;
 if(character==="maestro")return base;
 if(character==="tall"){
   let s=block(block(base,"body",bodyBow("#d7a27c","#69432e")),"head",tallHead);
   return rig(colors(s,{"#ca946b":"#e7ba91","#653923":"#69432e","#724125":"#855438","#6e3c25":"#855438"}),.73,1.045);
 }
 if(character==="woman"){
   let s=block(block(base,"body",womanBody),"head",womanHead);
   s=colors(s,{"#ca946b":"#f0c8a9","#653923":"#895239","#724125":"#b47960","#6e3c25":"#b47960","#eeece8":"#24242c","#f0ede7":"#24242c"});
   return rig(s,.87,1.01);
 }
 if(character==="homer"){
   let s=block(block(base,"body",bodyBow("#ffd52e","#3e2b08",true)),"head",homerHead);
   s=colors(s,{"#ca946b":"#ffd52e","#653923":"#3e2b08","#724125":"#9b771b","#6e3c25":"#9b771b"});
   return rig(s,1.04,.98);
 }
 let s=block(block(base,"body",snoopyBody),"head",snoopyHead);
 s=colors(s,{"#ca946b":"#fffdf8","#653923":"#18191d","#724125":"#494a51","#6e3c25":"#494a51","#26282d":"#fffdf8","#090a0c":"#18191d","#34363d":"#fffdf8","#111216":"#fffdf8","#eeece8":"#fffdf8","#f0ede7":"#fffdf8"});
 // White legs with outline, and distinct broad white paws; all their joints
 // remain identical to the other rigs so he conducts rather than bobs.
 s=s.replace('stroke="#fffdf8" stroke-width="2"','stroke="#fffdf8" stroke-width="11"');
 return rig(s,.89,.83);
}
