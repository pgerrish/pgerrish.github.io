// Original SVG character rigs, sharing the conductor's animated joint names.
// The artwork is separate from timing, score analysis, preferences and audio.
export const conductorCharacters=Object.freeze([
  Object.freeze({id:"maestro",label:"Original maestro",eyeRx:5,eyeRy:1}),
  Object.freeze({id:"woman",label:"Woman conductor",eyeRx:5.3,eyeRy:1.18}),
  Object.freeze({id:"mustache",label:"Mustachioed maestro",eyeRx:5.8,eyeRy:1.4}),
  Object.freeze({id:"beethoven",label:"Ludwig",eyeRx:5.1,eyeRy:.78}),
  Object.freeze({id:"mozart",label:"Wolfgang",eyeRx:5.5,eyeRy:1.3}),
  Object.freeze({id:"fanny",label:"Fanny",eyeRx:5.1,eyeRy:1.1}),
  Object.freeze({id:"bobinsky",label:"Bobinsky",eyeRx:3.8,eyeRy:.9}),
  Object.freeze({id:"snoopy",label:"Snoopy",eyeRx:1.5,eyeRy:.85,paw:true})
]);
export const characterFor=id=>conductorCharacters.find(c=>c.id===(id==="homer"?"mustache":id))??conductorCharacters[0];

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
const mustacheHead=`<g data-vc="head">
 <path d="M83 41Q79 20 92 12Q108 4 122 16Q129 24 126 43L124 58Q120 74 104 79Q91 75 85 60Z" fill="#d9aa7c" stroke="#795039" stroke-width="1.6"/>
 ${ears("#d49c6c","#7a5037")}
 <path d="M82 44Q76 25 84 15Q94 4 107 7Q122 7 128 20L126 31Q115 23 113 16Q100 23 92 17L85 37Z" fill="#46392d" stroke="#2a2119" stroke-width="1.8"/>
 <path d="M84 20Q94 10 108 10M107 11Q120 10 124 19M86 25Q95 16 105 15" fill="none" stroke="#87735b" stroke-width="1.25"/>
 ${features({brow:"#44362a",browWidth:4.0,eye:"#fff9ea",pupil:"#3c2c1d",pupilR:2.4,rx:5.8,ry:3.8,nose:'<path d="M104 44Q108 46 108 51L111 58Q108 62 103 59Q100 57 102 53Z" fill="#d9a97e" stroke="#815339" stroke-width="1.25"/><path d="M105 59Q97 63 88 61Q79 58 77 52Q73 50 74 55Q75 65 87 67Q98 68 104 63Q111 68 124 67Q136 65 137 55Q137 50 133 52Q132 58 124 61Q114 64 105 59Z" fill="#44372a" stroke="#2d231a" stroke-width="1.4"/><path d="M82 61Q93 67 102 62M108 62Q119 67 129 61" stroke="#8e795d" stroke-width=".9" fill="none"/>',detail:'<path d="M102 74Q104 72 106 74" stroke="#45362a" stroke-width="1.8" fill="none"/>'})}
 </g>`;

const beethovenBody=`<g data-vc="body">
 <path d="M94 75Q77 76 69 88L73 110L69 144Q83 151 100 144L105 137L113 146Q130 149 138 142L132 112L138 88Q126 77 115 75Z" fill="#313d4b" stroke="#161c24" stroke-width="2"/>
 <path d="M92 78L103 125L117 78Z" fill="#6f4f32" stroke="#373027" stroke-width="1"/>
 <path d="M91 78L81 85L91 98L86 104L103 127L97 97Z M116 78L128 86L115 98L122 104L105 127L109 98Z" fill="#4f5963" stroke="#28313a" stroke-width="1.4"/>
 <path d="M95 75V66H112V75L118 80L107 91L99 86L89 79Z" fill="#f4f0e4" stroke="#9f9585" stroke-width="1.2"/>
 <path d="M103 83L109 85L108 98L101 94Z" fill="#eee9db" stroke="#b1a493" stroke-width=".9"/>
 <circle cx="103" cy="108" r="1.8" fill="#bd9855"/><circle cx="103" cy="117" r="1.8" fill="#bd9855"/><circle cx="103" cy="128" r="1.8" fill="#bd9855"/>
 </g>`;
const beethovenFace=`<g data-vc="head">
 <path d="M75 47Q63 42 70 34Q58 25 75 20Q67 9 85 12Q87 0 100 7Q111 -1 118 8Q136 3 134 17Q150 15 146 27Q161 33 145 42Q153 51 143 58Q152 69 136 69Q137 81 123 76L87 76Q72 82 74 68Q59 63 69 55Z" fill="#b6b4ad" stroke="#77746d" stroke-width="1.8"/>
 <path d="M70 34Q80 17 98 16Q115 14 134 29M74 21Q86 8 100 13Q112 4 126 14M74 47Q66 37 80 32M134 24Q147 30 140 43M71 61Q83 59 82 70M136 45Q147 55 135 64" fill="none" stroke="#e5e3db" stroke-width="3.2"/>
 ${ears("#dbab7d","#805b43")}
 <path d="M82 40Q78 22 103 19Q127 21 128 41L125 60Q121 75 105 77Q90 76 82 61Z" fill="#d2a277" stroke="#79553b" stroke-width="1.7"/>
 <path d="M81 43Q75 34 85 24Q78 20 90 15Q101 7 111 19Q123 11 132 22L128 43Q120 39 119 31Q108 26 105 20Q94 32 86 34Z" fill="#d0cec5" stroke="#8b887d" stroke-width="1.5"/>
 <path d="M83 22Q95 9 106 18M111 18Q125 13 130 26M86 31Q95 23 98 19" stroke="#f2f0e6" fill="none" stroke-width="2"/>
 ${features({brow:"#65584b",browWidth:4.5,eye:"#fff5e2",pupil:"#3b3028",pupilR:2.0,rx:5.1,ry:2.6,nose:'<path d="M103 46Q101 51 99 57Q103 61 109 57L108 50" fill="#ca956b" stroke="#85583c" stroke-width="1.5"/>',mouth:"#763e32",mouthLine:"#62352c",detail:'<path d="M94 36Q104 34 114 36M94 39Q104 37 114 39M101 40L102 45M107 40L106 45" fill="none" stroke="#8e6449" stroke-width="1.05"/><path d="M93 69Q104 65 115 69" fill="none" stroke="#79503a" stroke-width="1.4"/>'})}
 </g>`;

const mozartBody=`<g data-vc="body">
 <path d="M94 75Q77 76 69 88L76 110L66 153Q103 163 142 153L130 110L138 88Q126 77 115 75Z" fill="#851b32" stroke="#421120" stroke-width="2"/>
 <path d="M91 79L103 126L117 79Z" fill="#d6ad5b" stroke="#8f6d35" stroke-width="1.2"/>
 <path d="M103 127L103 157" stroke="#5e152b" stroke-width="1.5"/><path d="M91 81L82 87L94 110L86 145M116 81L125 87L114 110L122 145" fill="none" stroke="#dcb961" stroke-width="2.5"/>
 <path d="M94 75V66H113V75L118 79L108 87L104 93L99 86L89 79Z" fill="#f9f0dc" stroke="#ac997f" stroke-width="1.2"/>
 <path d="M98 85L106 90L99 94L107 99" fill="none" stroke="#faf4e9" stroke-width="3"/>
 <circle cx="103" cy="108" r="1.8" fill="#f8d287"/><circle cx="103" cy="117" r="1.8" fill="#f8d287"/><circle cx="103" cy="125" r="1.8" fill="#f8d287"/>
 </g>`;
const mozartFace=`<g data-vc="head">
 <path d="M78 39Q67 26 78 18Q83 4 103 8Q128 4 135 22Q143 34 130 44L137 68Q125 83 112 72L88 76Q73 79 70 67L77 52Z" fill="#dcdad4" stroke="#9c9990" stroke-width="1.6"/>
 <path d="M85 36Q85 20 103 18Q123 18 125 35L125 56Q120 72 104 77Q87 73 83 59Z" fill="#f2c29a" stroke="#a87658" stroke-width="1.4"/>
 <path d="M80 41Q74 28 83 17Q96 5 114 13Q129 13 132 29L125 40Q116 33 110 22Q95 31 83 35Z" fill="#efede8" stroke="#aaa79d" stroke-width="1.5"/>
 <path d="M83 23Q98 10 124 20M86 30Q102 18 122 26" fill="none" stroke="#fffdfa" stroke-width="2.4"/>
 ${ears("#e7b28b","#a67051")}
 ${[-1,1].map(s=>[39,51,63].map(y=>`<path d="M${103+s*23} ${y-6}q${s*11} -3 ${s*10} 5q${-s*2} 8 ${-s*9} 4q${-s*6} -5 ${s*1} -7q${s*4} -2 ${s*3} 3" fill="#fffdfa" stroke="#aaa79d" stroke-width="1.3"/>`).join("")).join("")}
 ${features({brow:"#715034",browWidth:3.4,eye:"#fff8ea",pupil:"#70401c",pupilR:2.7,rx:5.5,ry:3.8,nose:'<path d="M104 48Q100 55 102 58Q106 60 109 56" fill="#e5ae82" stroke="#aa7454" stroke-width="1.2"/>',mouth:"#b65f4e",mouthLine:"#8e4936",detail:'<path d="M89 58L94 59M114 59L120 58" fill="none" stroke="#e89b82" stroke-width="1.8"/>'})}
 </g>`;
const fannyBody=`<g data-vc="body">
 <path d="M94 72Q78 75 69 88L79 105L89 111L75 137L63 164Q102 174 142 164L131 138L116 111L129 105L138 88Q126 76 112 72Z" fill="#25252b" stroke="#101016" stroke-width="2"/>
 <path d="M94 73V66H113V73L120 79L104 99L87 79Z" fill="#e8bf9e" stroke="#986b53" stroke-width="1.3"/>
 <path d="M86 77Q94 93 104 107Q113 93 121 77L131 84Q117 100 104 115Q90 99 76 84Z" fill="#878a80" stroke="#bfc0b3" stroke-width="1.6" stroke-dasharray="2 1.3"/>
 <path d="M95 73Q104 76 113 73" fill="none" stroke="#2c2520" stroke-width="3"/>
 <circle cx="104" cy="75" r="1.6" fill="#c3a46c"/>
 <path d="M89 114L75 163M100 116L95 168M109 116L112 168M118 114L131 163" fill="none" stroke="#3d3d43" stroke-width="1.2"/>
 </g>`;
const fannyFace=`<g data-vc="head">
 <path d="M77 37Q66 16 87 10Q103 1 123 10Q141 18 132 40L136 67Q131 83 115 75L89 79Q72 83 71 66Z" fill="#2d211e" stroke="#181311" stroke-width="1.8"/>
 <path d="M84 40Q84 19 103 17Q123 19 126 39L124 57Q118 73 104 77Q90 72 84 57Z" fill="#e8bf9e" stroke="#936a51" stroke-width="1.5"/>
 <path d="M81 44Q73 30 80 18Q90 8 103 10Q117 5 130 19Q136 31 125 43L120 30Q108 23 103 17Q96 29 85 34L84 44Z" fill="#30231e" stroke="#1b1512" stroke-width="1.5"/>
 <path d="M103 10L103 17M102 14Q90 16 82 30M104 14Q118 16 126 30" fill="none" stroke="#9c7960" stroke-width="1.2"/>
 ${ears("#e1ae8b","#9a6b51")}
 ${[-1,1].map(s=>[38,47,56,65,74].map(y=>`<path d="M${103+s*21} ${y-5}q${s*9} -3 ${s*8} 4q-1 7 ${-s*8} 4q${-s*4} -4 ${s*1} -6" fill="none" stroke="#30221d" stroke-width="4.7"/><path d="M${103+s*24} ${y-5}q${s*6} 4 0 7" fill="none" stroke="#624738" stroke-width=".9"/>`).join("")).join("")}
 ${features({brow:"#493128",browWidth:2.4,eye:"#fff4e3",eyeOutline:"#6c4837",pupil:"#513222",pupilR:2.25,rx:5.1,ry:2.9,nose:'<path d="M104 47Q101 53 101 58Q104 60 108 57" fill="none" stroke="#ac795c" stroke-width="1.25"/>',mouth:"#a45f50",mouthLine:"#834737"})}
 </g>`;
const bobinskyBody=`<g data-vc="body">
 <ellipse cx="103" cy="111" rx="31" ry="33" fill="#80aab4" stroke="#416478" stroke-width="1.5"/>
 <path d="M83 80L93 80Q103 88 113 80L123 80L129 96Q140 118 133 131Q103 138 73 131Q67 113 77 94Z" fill="#d8bc7d" stroke="#a1814e" stroke-width="1.6"/>
 <path d="M81 98L77 124M87 93L83 129M95 93L92 130M103 94V130M111 94L115 130M119 93L123 129M125 98L129 124" fill="none" stroke="#b99960" stroke-width="1.1"/>
 <circle cx="121" cy="95" r="4.3" fill="#c7a25a" stroke="#806839" stroke-width="1.25"/><circle cx="121" cy="95" r="2.4" fill="#80aab4"/>
 <path d="M103 133V140M100 135L106 136M100 139L105 140" stroke="#527783" stroke-width="1.2"/>
 <path d="M81 140Q103 146 125 140L123 155L108 155L103 148L98 155L83 155Z" fill="#665395" stroke="#342e61" stroke-width="1.7"/>
 </g>`;
const bobinskyFace=`<g data-vc="head">
 <path d="M91 42Q88 29 96 19Q104 13 111 21Q118 29 116 43L120 58Q122 74 104 79Q88 76 87 62Z" fill="#8db4bf" stroke="#527483" stroke-width="1.6"/>
 <path d="M103 43Q99 54 100 58Q106 62 112 57L109 49" fill="#98c0c7" stroke="#567986" stroke-width="1.2"/>
 ${ears("#8db4bf","#527483")}
 ${features({brow:"#302b29",browWidth:3.3,eye:"#fff4d9",eyeOutline:"#536d76",pupil:"#403429",pupilR:1.9,rx:3.8,ry:2.1,nose:'<path d="M103 47Q101 54 100 58Q105 62 110 57" fill="#9ac0c8" stroke="#557582" stroke-width="1.2"/>',mouth:"#34474f",mouthLine:"#364a50",detail:'<path d="M104 59Q91 54 82 59Q74 63 75 76M104 59Q116 54 125 59Q134 63 133 76M104 60Q91 58 85 66L82 79M105 60Q118 58 123 66L125 79" fill="none" stroke="#302a28" stroke-width="1.2"/>'})}
 </g>`;
// Soft studio light from the upper left, reflected cool light below and
// rounded falloff toward the silhouette. These materials stay attached to
// each articulated SVG shape, so the shading follows every pose and scales
// cleanly at any conductor size. No background or rectangular image.
const dogMaterials=`<radialGradient id="vc-dog-fur" cx="32%" cy="22%" r="83%" fx="25%" fy="17%">
  <stop offset="0" stop-color="#f6f3ed"/><stop offset=".38" stop-color="#eeeae2"/>
  <stop offset=".68" stop-color="#e5e6e7"/><stop offset=".88" stop-color="#b4bcc7"/><stop offset="1" stop-color="#8e98a7"/>
 </radialGradient>
 <radialGradient id="vc-dog-body" cx="31%" cy="24%" r="86%" fx="25%" fy="20%">
  <stop offset="0" stop-color="#f5f2eb"/><stop offset=".43" stop-color="#f8f8f4"/><stop offset=".74" stop-color="#d6dbe1"/>
  <stop offset=".94" stop-color="#a2acba"/><stop offset="1" stop-color="#8b96a8"/>
 </radialGradient>
 <linearGradient id="vc-dog-limb" x1="10%" y1="6%" x2="93%" y2="91%">
  <stop offset="0" stop-color="#f5f2eb"/><stop offset=".44" stop-color="#f5f6f6"/><stop offset=".75" stop-color="#c7ced6"/><stop offset="1" stop-color="#9ca7b7"/>
 </linearGradient>
 <radialGradient id="vc-dog-paw" cx="30%" cy="22%" r="88%">
  <stop offset="0" stop-color="#f5f2eb"/><stop offset=".47" stop-color="#f4f6f5"/><stop offset=".77" stop-color="#c9d0db"/><stop offset="1" stop-color="#8d99aa"/>
 </radialGradient>
 <linearGradient id="vc-dog-ear" x1="10%" y1="4%" x2="92%" y2="100%">
  <stop offset="0" stop-color="#565e6e"/><stop offset=".24" stop-color="#313844"/><stop offset=".57" stop-color="#11151c"/>
  <stop offset=".84" stop-color="#090c12"/><stop offset="1" stop-color="#2e3642"/>
 </linearGradient>
 <radialGradient id="vc-dog-nose" cx="30%" cy="22%" r="85%">
  <stop offset="0" stop-color="#41434b"/><stop offset=".24" stop-color="#303039"/>
  <stop offset=".55" stop-color="#202129"/><stop offset=".83" stop-color="#17171e"/><stop offset="1" stop-color="#29313f"/>
 </radialGradient>
 <radialGradient id="vc-dog-eye" cx="33%" cy="22%" r="83%">
  <stop offset="0" stop-color="#788696"/><stop offset=".29" stop-color="#343c4b"/><stop offset=".63" stop-color="#12141d"/><stop offset="1" stop-color="#07090d"/>
 </radialGradient>
 <linearGradient id="vc-dog-bow" x1="11%" y1="3%" x2="89%" y2="100%">
  <stop offset="0" stop-color="#90ceff"/><stop offset=".25" stop-color="#348ce9"/><stop offset=".5" stop-color="#1553b7"/><stop offset=".78" stop-color="#08286d"/>
  <stop offset="1" stop-color="#3378c5"/>
 </linearGradient>
 <radialGradient id="vc-dog-contact"><stop offset="0" stop-color="#52627a" stop-opacity=".46"/><stop offset="1" stop-color="#65728a" stop-opacity="0"/></radialGradient>
 <radialGradient id="vc-dog-sheen"><stop offset="0" stop-color="#f5f2eb" stop-opacity=".69"/><stop offset=".65" stop-color="#f5f2eb" stop-opacity=".18"/><stop offset="1" stop-color="#f5f2eb" stop-opacity="0"/></radialGradient>`;
const snoopyBody=`<g data-vc="body">
 <path d="M96 73Q76 79 72 89Q73 101 83 105Q77 116 77 134Q82 144 102 145Q123 144 132 136Q133 120 124 104Q135 101 137 89Q129 79 113 73Z" fill="url(#vc-dog-body)" stroke="#7c8592" stroke-width="1.25"/>
 <path d="M126 121Q139 120 146 112Q148 120 137 129L129 134" fill="url(#vc-dog-fur)" stroke="#78818e" stroke-width="1.15"/>
 <path d="M116 121Q130 116 131 128Q132 137 122 139Q114 137 116 121Z" fill="url(#vc-dog-ear)"/>
 <ellipse cx="103" cy="83" rx="23" ry="9" fill="url(#vc-dog-contact)"/><ellipse cx="94" cy="113" rx="17" ry="22" transform="rotate(17 94 113)" fill="url(#vc-dog-sheen)" opacity=".19"/>
 <path d="M90 80Q104 86 117 80" stroke="#202126" stroke-width="4" fill="none"/>
 ${bow.replaceAll("url(#vc-tie)","url(#vc-dog-bow)").replace('#2278dc','url(#vc-dog-bow)')}
 </g>`;
const snoopyHead=`<g data-vc="head">
 <g data-vc="ear-left"><path d="M78 25Q63 27 64 46L62 67Q61 83 73 87Q87 88 88 74L89 34Z" fill="url(#vc-dog-ear)" stroke="#131721" stroke-width="1.15"/><path d="M72 33Q67 39 69 54Q66 70 72 76" fill="none" stroke="#8793a4" stroke-opacity=".13" stroke-width="2.25"/></g>
 <g data-vc="ear-right"><path d="M129 25Q145 29 144 47L147 70Q148 86 135 88Q120 88 120 66L120 34Z" fill="url(#vc-dog-ear)" stroke="#131721" stroke-width="1.15"/><path d="M139 37Q144 50 141 63Q145 77 137 82" fill="none" stroke="#8b98a8" stroke-opacity=".09" stroke-width="1.8"/></g>
 <path data-vc="dog-head" d="M83 35Q79 19 88 12Q100 4 117 10Q132 16 129 34Q141 42 140 54Q140 69 125 74Q107 83 87 74Q69 71 70 54Q68 43 83 35Z" fill="url(#vc-dog-fur)" stroke="#818997" stroke-width="1.15"/>
 <ellipse cx="100" cy="26" rx="18" ry="13" transform="rotate(-27 100 26)" fill="url(#vc-dog-sheen)" opacity=".17"/>
 <path d="M83 32Q83 18 91 14" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="2"/>
 ${features({brow:"#3b414e",browWidth:1.2,eye:"url(#vc-dog-eye)",eyeOutline:"#16191f",pupil:"#18191d",pupilR:1,rx:1.5,ry:2.8,nose:'<g data-vc="dog-nose"><ellipse cx="104" cy="56" rx="10.8" ry="7.2" fill="url(#vc-dog-nose)" stroke="#151820" stroke-width=".9"/><ellipse cx="100.5" cy="53.2" rx="3.3" ry="1.4" transform="rotate(-13 100.5 53.2)" fill="#777882" opacity=".13"/><ellipse cx="110" cy="59" rx="1.8" ry=".7" fill="#666871" opacity=".12"/></g>',mouth:"#25252a",mouthLine:"#202126",detail:'<path d="M89 64Q97 70 104 66" fill="none" stroke="#222329" stroke-width="1.8"/><path d="M116 64Q122 65 125 61" stroke="#222329" fill="none" stroke-width="1.3"/>'})}
 </g>`;

const block=(base,part,replacement)=>base.replace(new RegExp('<g data-vc="'+part+'">[\\s\\S]*?\\n  </g>'),replacement);
const colors=(base,palette)=>{for(const [old,color] of Object.entries(palette))base=base.replaceAll(old,color);return base};
const rig=(base,sx,sy)=>base.replace('<g filter="url(#vc-shadow)"','<g data-vc-rig="true" transform="translate(103 173) scale('+sx+' '+sy+') translate(-103 -173)" filter="url(#vc-shadow)"');
export function conductorArt(base,id){
 const character=characterFor(id).id;
 if(character==="maestro")return base;
 if(character==="woman"){
   let s=block(block(base,"body",womanBody),"head",womanHead);
   s=colors(s,{"#ca946b":"#f0c8a9","#653923":"#895239","#724125":"#b47960","#6e3c25":"#b47960","#eeece8":"#24242c","#f0ede7":"#24242c"});
   return rig(s,.87,1.01);
 }
 if(character==="mustache"){
   let s=block(block(base,"body",bodyBow("#d0a070","#795039")),"head",mustacheHead);
   s=colors(s,{"#ca946b":"#d9aa7c","#653923":"#795039","#724125":"#80573b","#6e3c25":"#80573b"});
   return rig(s,.76,1.045);
 }
 if(character==="beethoven"){
   let s=block(block(base,"body",beethovenBody),"head",beethovenFace);
   s=colors(s,{"#ca946b":"#d2a277","#653923":"#79553b","#724125":"#83593c","#6e3c25":"#83593c","#26282d":"#3b4653"});
   return rig(s,.94,.94);
 }
 if(character==="mozart"){
   let s=block(block(base,"body",mozartBody),"head",mozartFace);
   s=colors(s,{"#ca946b":"#f2c29a","#653923":"#a87658","#724125":"#a87658","#6e3c25":"#a87658","#26282d":"#851b32","#34363d":"#851b32"});
   return rig(s,.90,.96);
 }
 if(character==="fanny"){
   let s=block(block(base,"body",fannyBody),"head",fannyFace);
   s=colors(s,{"#ca946b":"#e8bf9e","#653923":"#936a51","#724125":"#936a51","#6e3c25":"#936a51","#26282d":"#25252b"});
   return rig(s,.89,.98);
 }
 if(character==="bobinsky"){
   let s=block(block(base,"body",bobinskyBody),"head",bobinskyFace);
   s=colors(s,{"#ca946b":"#8db4bf","#653923":"#527483","#724125":"#527483","#6e3c25":"#527483","#26282d":"#80aab4","#34363d":"#80aab4"});
   return rig(s,.93,1.01);
 }
 let s=block(block(base,"body",snoopyBody),"head",snoopyHead).replace("</defs>",dogMaterials+"</defs>");
 s=colors(s,{"#ca946b":"url(#vc-dog-paw)","#653923":"#787f8b","#724125":"#8b94a1","#6e3c25":"#8b94a1","#26282d":"url(#vc-dog-limb)","#090a0c":"#929ba8","#34363d":"url(#vc-dog-limb)","#111216":"url(#vc-dog-paw)","#eeece8":"#e4e8ec","#f0ede7":"#e4e8ec"});
 // Thin soft sculpted edges and cylindrical arm/leg highlights replace the
 // former heavy cartoon outlines. Keep the baton a real contrasting prop.
 s=s.replace(/(data-vc="(?:free-edge|sleeve-edge)"[^>]*stroke=")#090a0d"/g,'$1#828c9b"')
   .replace('stroke="#828c9b" stroke-width="14"','stroke="#828c9b" stroke-width="12"')
   .replace('stroke="#828c9b" stroke-width="15.5"','stroke="#828c9b" stroke-width="13"')
   .replace('stroke="url(#vc-dog-limb)" stroke-width="9.5"','stroke="url(#vc-dog-limb)" stroke-width="10.8"')
   .replace('stroke="url(#vc-dog-limb)" stroke-width="10.5"','stroke="url(#vc-dog-limb)" stroke-width="11.8"');
 s=s.replace('stroke="#929ba8" stroke-width="15"','stroke="#929ba8" stroke-width="13"')
   .replace('stroke="url(#vc-dog-limb)" stroke-width="2"','stroke="url(#vc-dog-limb)" stroke-width="11.5"');
 s=s.replace('flood-opacity=".26"','flood-opacity=".35"').replace('dy="1.6" stdDeviation="1.5"','dy="2.1" stdDeviation="2"');
 // White legs with outline, and distinct broad white paws; all their joints
 // remain identical to the other rigs so he conducts rather than bobs.

 return rig(s,.89,.83);
}
