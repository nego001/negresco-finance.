import {listAgentCatalog} from '../../packages/contracts/src/agent-catalog-v1.mjs';
// Original, stylized fictional character portraits, not photographs or
// depictions of real people. All assets are local and contain no remote links.
const designs={
 negresco:['#493026','#231b20','#a6beaf','#203a37','short',true,false],
 cto:['#d6a37f','#382b27','#9aaec0','#243449','short',true,true],
 finance:['#d8ae91','#493328','#d4bdad','#344d48','long',false,true],
 goals:['#986447','#2a2320','#c6a7bc','#65465e','curly',false,false],
 guardian:['#805038','#201b19','#a0b3b7','#34434a','short',true,false],
 gaming:['#b9825f','#242224','#b5a9d1','#4b3d69','sweep',false,false],
 shopping:['#edc2a0','#75513e','#d0b3a2','#724f45','long',false,false],
 offers:['#a36c51','#3a2424','#d1bd8f','#735b38','curly',false,false],
 'open-finance':['#c58f70','#25242a','#aab7d2','#374b68','long',false,true],
 cards:['#e0b79a','#52352b','#b3c6b9','#405c50','bob',false,false],
 pix:['#a66a47','#29201d','#a6c7c4','#315653','sweep',true,false],
 subscriptions:['#b97c62','#392723','#d0bac7','#6c4659','bob',false,true],
 investments:['#d2a27d','#574333','#b8bfa5','#45533e','short',true,false],
 debt:['#754b38','#24201e','#b1b9c2','#3f4b5c','short',true,true],
 documents:['#e6bca0','#3f2c24','#cbc1ab','#665d4a','long',false,true],
 bills:['#b77d58','#59392b','#b8c7d2','#3f566c','curly',false,false],
 auditor:['#d1a487','#67605d','#c4b8aa','#4b4b4b','short',true,true]
};
const known=new Set(listAgentCatalog().visibleAgents.map(a=>a.id));
if(known.size!==Object.keys(designs).length||[...known].some(id=>!Object.hasOwn(designs,id)))throw Error('portrait catalog drift');
export function getWorkspacePortrait(id){
 if(typeof id!=='string'||!known.has(id))return null;
 const [skin,hair,bg,shirt,style,beard,glasses]=designs[id];
 const long=style==='long'||style==='curly', bob=style==='bob';
 const back=long||bob?'<path d="M28 45Q22 12 60 12Q98 12 94 48L100 '+(long?'108':'83')+'Q60 120 20 '+(long?'108':'83')+'Z" fill="'+hair+'"/>':'';
 const top=style==='curly'?'<path d="M29 43Q15 31 29 25Q22 10 42 12Q53 0 66 11Q84 1 89 18Q105 17 96 36L90 44Q76 20 45 29L32 45Z" fill="'+hair+'"/>':style==='sweep'?'<path d="M31 42Q23 7 74 12Q99 19 91 43Q76 19 45 28L32 43Z" fill="'+hair+'"/>':'<path d="M31 44Q23 11 60 11Q95 11 90 44Q81 26 65 23Q50 33 33 34Z" fill="'+hair+'"/>';
 const facial=beard?'<path d="M40 66Q44 87 60 88Q76 87 80 66Q72 76 60 77Q48 76 40 66Z" fill="'+hair+'" opacity=".65"/>':'';
 const lenses=glasses?'<g fill="none" stroke="#253039" stroke-width="2"><rect x="36" y="45" width="21" height="13" rx="5"/><rect x="63" y="45" width="21" height="13" rx="5"/><path d="M57 50H63"/></g>':'';
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="'+bg+'"/>'+back+'<path d="M0 120Q3 91 42 84L78 84Q117 91 120 120" fill="'+shirt+'"/><path d="M49 73H71V93Q60 104 49 93Z" fill="'+skin+'"/><ellipse cx="31" cy="53" rx="6" ry="9" fill="'+skin+'"/><ellipse cx="89" cy="53" rx="6" ry="9" fill="'+skin+'"/><path d="M31 43Q34 19 60 19Q86 19 89 43V60Q86 80 60 84Q34 80 31 60Z" fill="'+skin+'"/>'+top+'<path d="M39 42Q46 38 53 42M67 42Q74 38 81 42" stroke="'+hair+'" stroke-width="2.2" fill="none" stroke-linecap="round"/><ellipse cx="47" cy="51" rx="2.6" ry="3.3" fill="#29282a"/><ellipse cx="73" cy="51" rx="2.6" ry="3.3" fill="#29282a"/><path d="M60 51L57 62Q60 64 63 62" fill="none" stroke="#55372d" opacity=".45" stroke-width="1.5" stroke-linecap="round"/>'+facial+'<path d="M53 70Q60 74 67 70" stroke="#633b35" fill="none" stroke-width="1.6" stroke-linecap="round"/>'+lenses+'<path d="M42 84L60 97L78 84" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width="2"/></svg>';
}
export function workspacePortraitUrl(id){return getWorkspacePortrait(id)===null?null:'/portraits/'+id+'.svg';}
