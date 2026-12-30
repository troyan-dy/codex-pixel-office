'use strict';
// A low resolution room and independent sprite poses. Coordinates are integral pixels.
function studio(canvas){
 const g=canvas.getContext('2d'), ink='#30293d',wood='#b76b4e',light='#ffd591';
 const teams=[['#4884ce','#294b88','#614045','#a36945'],['#ed8263','#ad4d48','#402f48','#765065'],
 ['#58af99','#307873','#9a4e36','#df8c4c'],['#a280d8','#7254a6','#554457','#866583'],
 ['#f3ad45','#b96837','#36304c','#5a5481'],['#d76f9d','#984973','#885634','#d39558']];
 function r(x,y,w,h,c){g.fillStyle=c;g.fillRect(Math.round(x),Math.round(y),w,h)}
 function box(x,y,w,h,c,b=ink){r(x,y,w,h,b);r(x+1,y+1,w-2,h-2,c)}
 function round(x,y,w,h,c,b=ink){
  r(x+2,y,w-4,h,b);r(x,y+2,w,h-4,b);r(x+1,y+1,w-2,h-2,b);
  r(x+2,y+1,w-4,h-2,c);r(x+1,y+2,w-2,h-4,c)
 }
 function sprite(lines,x,y,palette){
  lines.forEach((s,j)=>{for(let i=0;i<s.length;i++)if(palette[s[i]])r(x+i,y+j,1,1,palette[s[i]])})
 }
 function plant(x,y){
  sprite(['      kk','     kggk','  kk kglk',' kgkgkggk  kk',' kglgkgk  kggk','  kggkdk kglk','   kkggkkggk','     kdddgk','      kdk','  kkkkkkkkk','  khhhhhhbk','  kbbbbbbbk','   khhhbbk','   kbhbbbk','   kbbbbbk','    kkkkk'],x,y,{k:ink,g:'#5c9b68',d:'#41665a',l:'#a6c76c',h:'#efa771',b:'#c96b56'})
 }
 function wall(w,h,t){
  const mid=Math.floor(w/2), now=new Date(),night=now.getHours()>=20||now.getHours()<7;
  r(0,0,w,h,'#e6b07f');r(0,0,w,48,'#ffe2ad');r(0,44,w,2,'#daa06f');r(0,46,w,2,'#89564c');
  for(let y=49,j=0;y<h;y+=10,j++){
   r(0,y,w,1,'#d39b72');r(0,y+1,w,1,'#f4c38d');
   for(let x=(j*31)%52;x<w;x+=52){r(x,y-9,1,9,'#d39b72');r(x+5,y+5,9,1,'#e0a474');r(x+38,y+3,4,1,'#f5c08b')}
  }
  // Window with a stepped skyline, shifting clouds and a pixel sun.
  let x=mid-34;
  r(x+2,9,69,32,'#efbd87');box(x,6,68,31,'#af7152');r(x+2,8,64,27,night?'#555682':'#91cfe2');
  r(x+2,21,64,14,night?'#786892':'#bde3dc');
  round(x+48,11,8,8,night?'#fff5cd':'#ffce60','#fff3bf');
  for(let j=0;j<2;j++){
   let c=x+4+(Math.floor(t/48)+j*22)%46,y=15+j*6;
   let cloud=night?'#9b93b8':'#fff7dd';r(c,y,13,2,cloud);r(c+4,y-2,5,3,cloud);r(c+2,y-1,8,2,cloud)
  }
  for(let j=0;j<8;j++){
   let a=x+2+8*j,y=26+(j*5)%7;r(a,y,8,35-y,night?'#3e415e':'#8baebb');
   r(a+3,y-2,3,2,night?'#3e415e':'#8baebb');
   for(let i=y+2;i<34;i+=3)r(a+2,i,2,1,night?'#ffd18a':'#d0e7dc')
  }
  for(let i of [22,44]){r(x+i,7,2,29,'#905949');r(x+i,7,1,29,light)}
  box(x-2,35,72,4,light);
  if(w>134){
   let a=Math.floor((mid-34)/2);
   box(a-13,12,26,19,wood);r(a-11,14,22,15,'#cd895d');
   for(let i=0;i<3;i++){r(a-9+i*7,16+(i%2)*3,5,7,['#fff0c8','#f6ac91','#a5daca'][i]);r(a-7+i*7,16+(i%2)*3,1,1,ink)}
   a=w-a;round(a-8,11,16,16,'#fff4d7');r(a,13,1,2,wood);r(a,24,1,2,wood);r(a-6,19,2,1,wood);r(a+5,19,2,1,wood);
   for(let [v,k] of [[now.getMinutes()/60,5],[now.getHours()/12,3]])for(let j=0;j<=k;j++)r(a+Math.sin(v*6.28)*j,19-Math.cos(v*6.28)*j,1,1,ink);
   plant(3,34);plant(w-19,34)
  }
 }
 function head(x,y,k,mood,f){
  const [coat,shade,hair,shine]=teams[k%teams.length],dead=mood==='dead';
  const skin=dead?'#b4b2b1':['#ffcb94','#ffdbb0','#cf8c69','#f9b985'][k%4],dark=dead?'#7b7581':hair,hi=dead?'#98929c':shine;
  round(x,y,18,16,dark);r(x+2,y+1,12,2,hi);r(x+4,y,9,1,dark);
  if(k%3===0){r(x+3,y-2,4,2,ink);r(x+5,y-1,4,2,dark);r(x+1,y+4,2,4,hi)}
  if(k%3===1){round(x-3,y+1,6,7,dark);r(x-2,y+3,2,2,hi)}
  if(k%3===2){r(x+13,y-1,3,2,ink);r(x+10,y-2,3,3,dark)}
  r(x+4,y+6,13,8,skin);r(x+6,y+14,9,1,skin);r(x+2,y+9,3,3,skin);
  r(x+4,y+5,4,2,dark);r(x+9,y+5,3,2,dark);r(x+3,y+6,2,4,dark);
  if(!dead){r(x+5,y+12,3,1,'#ec9377');r(x+15,y+12,2,1,'#ec9377')}
  for(let a of [7,14]){
   if(dead) sprite(['x x',' x ','x x'],x+a-1,y+8,{x:ink});
   else if(mood==='sleep'||f%38===0)r(x+a-1,y+10,3,1,ink);
   else{r(x+a,y+8,2,3,ink);r(x+a,y+8,1,1,'#fff4cc')}
  }
  r(x+10,y+12,2,1,dead?'#755568':ink);
  if(k%4===0&&!dead){r(x+1,y+3,2,7,ink);box(x,y+8,5,6,coat);r(x+1,y+9,1,3,shade)}
 }
 function zed(x,y,col){sprite(['xxxx','  x ',' x  ','xxxx'],x,y,{x:col})}
 function person(x,y,state,k,t,chosen){
  const [coat,shade]=teams[k%teams.length],f=t+11*k,typing=state==='work',sleep=state==='sleep',dead=state==='dead';
  const bounce=typing?(f>>1)%2:sleep?(f>>3)%2:0;
  g.save();g.translate(x,y);
  r(-24,-2,49,3,'#c38c68');r(-20,1,40,1,'#c38c68');
  if(chosen){r(-23,2,46,1,'#805343');r(-21,3,42,1,'#f9d9a1')}
  if(dead){
   // Collapsed pose with crossed eyes. The disconnected terminal is dark.
   box(12,-23,14,12,'#665a67');r(14,-21,10,7,'#393548');r(18,-11,2,3,ink);r(14,-9,10,2,ink);
   box(-6,-9,16,8,'#918b96');box(7,-8,12,5,'#5e5967');r(17,-10,4,8,ink);
   round(-1,-5,9,5,'#b4b2b1');head(-23,-16,k,state,f);
   sprite([' xxxx ','xxxxxx','x xx x','xxxxxx',' xxxx ',' x  x '],-12,-26,{x:'#766074'})
  }else{
   round(-22,-25,11,21,'#795766');r(-20,-23,6,12,'#996270');r(-18,-5,3,4,ink);r(-22,-2,12,2,ink);
   box(-14,-18,14,13,coat);r(-13,-12,4,6,shade);box(-5,-9,8,8,'#4e4b66');r(-4,-2,9,2,ink);
   box(-7,-12,3,12,wood);box(20,-12,3,12,wood);box(-10,-15,36,5,wood);r(-9,-14,34,1,light);
   let hx=sleep?-13:-17,hy=(sleep?-30:-37)+bounce;
   head(hx,hy,k,state,f);
   box(-11,-17,9,5,coat);box(-4,-17+(typing?f%2:0),7,4,'#ffcb94');
   if(sleep){box(-10,-17,14,4,'#ffdbb0');zed(3,-34-(f>>2)%4,'#614a70');zed(9,-40-(f>>2)%4,'#947396')}
   else if(state==='unknown'){sprite(['xxx','  x',' xx',' x ','   ',' x '],-5,-46,{x:ink})}
   box(7,-29,17,13,'#746379');r(9,-27,13,9,typing?'#273846':'#403a50');
   r(14,-16,3,2,ink);r(10,-16,11,1,ink);r(1,-16,8,1,'#574359');
   if(typing){
    for(let i=0;i<4;i++){r(10+(i%2)*2,-26+2*i,2+(i*3+(f>>2))%6,1,['#79d7b5','#ffe49a','#ef9d88','#82c9f8'][i])}
    if(f%8<4)r(18,-20,2,1,'#fff6d0');
    for(let i=0;i<2;i++)r(1+2*i,-20-((f+3*i)%4),1,2,'#fff1c1')
   }else r(20,-17,2,1,'#ecb463');
   if(k%2===0){box(-25,-15,7,5,'#ec8f68');r(-24,-14,5,1,light)}
  }
  g.restore()
 }
 return {wall,person}
}
