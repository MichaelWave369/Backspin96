import {clamp,beatLength} from './audio.js'

const vertex=`
attribute vec3 xyz;
attribute vec3 rgb;
attribute float light;
uniform mat4 view;
uniform mat4 projection;
uniform float pulse;
varying vec3 tint;
void main(){
  vec4 eye=view*vec4(xyz,1.0);
  gl_Position=projection*eye;
  float fog=clamp(length(eye.xyz)*.025,0.,.84);
  tint=mix(rgb*(1.+pulse*light),vec3(.067,.038,.12),fog);
}`
const fragment=`
precision mediump float;
varying vec3 tint;
void main(){gl_FragColor=vec4(tint,1.);}`
const lime=[.63,.92,.18],violet=[.65,.33,1], amber=[1,.54,.2], frame=[.21,.22,.28], ink=[.047,.05,.073]
export function geometry(){
 const verts=[]
 const quad=(a,b,c,d,color,react=0)=>{
    for(const p of [a,b,c,a,c,d]) verts.push(...p,...color,react)
 }
 function box(x,y,z,w,h,d,c,lit=0){
   const a=x-w/2,b=x+w/2,r=z-d/2,s=z+d/2,t=y+h
   const dark=c.map(v=>v*.63),top=c.map(v=>v*1.13)
   quad([a,y,s],[b,y,s],[b,t,s],[a,t,s],c,lit)
   quad([a,y,r],[b,y,r],[b,t,r],[a,t,r],c,lit)
   quad([a,y,r],[a,y,s],[a,t,s],[a,t,r],dark,lit)
   quad([b,y,r],[b,y,s],[b,t,s],[b,t,r],dark,lit)
   quad([a,t,r],[b,t,r],[b,t,s],[a,t,s],top,lit)
   quad([a,y,r],[b,y,r],[b,y,s],[a,y,s],dark,lit)
 }
 function disc(x,y,z,r1,r2,color,upright=false,lit=0){
    const point=(t,r)=>[x+Math.cos(t)*r,y+(upright?Math.sin(t)*r:0),z+(upright?0:Math.sin(t)*r)]
    for(let i=0;i<48;i++){
      const t=Math.PI*i/24,k=Math.PI*(i+1)/24
      quad(point(t,r1),point(t,r2),point(k,r2),point(k,r1),color,lit)
    }
 }
 return {verts,box,quad,disc}
}
export function warehouse(){
 const g=geometry(),{box,disc,quad}=g
 box(0,-.2,-6,23,.2,28,ink)
 box(0,8,-6,23,.3,28,ink)
 box(0,0,-19,23,8,.4,ink)
 box(0,0,7.8,23,8,.2,ink)
 for(let i=-10;i<=10;i++)box(i,0,-6,.018,.004,26,[.17,.11,.24])
 for(let i=-18;i<8;i++)box(0,0,i,22,.005,.02,[.21,.14,.31])
 for(let z=-17;z<=7;z+=3){
   box(0,7.4,z,22,.35,.22,frame)
   for(const side of [-1,1]){
     const c=side<0?lime:violet
     box(10*side,0,z,.4,7.5,.4,frame)
     box(9.78*side,.3,z,.03,6,.095,c,.5)
     box(6*side,7.33,z,5,.04,.06,c,.45)
     box(4*side,7.3,z,.04,.04,3,frame)
   }
 }
 for(const side of [-1,1]){
   const c=side<0?lime:violet
   box(11*side,0,-6,.2,8,27,[.12,.12,.16])
   for(let i=0;i<6;i++)box(10.75*side,1+i*.8,-6,.1,.045,27,i%2?c:frame,.3)
   for(let i=0;i<4;i++){
     const x=side*(3.4+i*1.7)
     box(x,0,-15.7,1.45,6.3-i*.5,1.4,[.13,.14,.18])
     for(let j=0;j<3;j++){
       disc(x,.85+j*1.55,-14.98,0,.65,ink,true)
       disc(x,.85+j*1.55,-14.97,.57,.6,c,true,.4)
       disc(x,.85+j*1.55,-14.96,0,.28,frame,true)
     }
   }
   for(let i=0;i<5;i++){
    const x=side*(1+i*1.7)
    quad([x,7.35,-12],[x+.07,7.35,-12],[-x*.8+.07,.1,-8],[-x*.8,.1,-8],i%2?c:[.45,.28,.67],.25)
   }
 }
 disc(0,4.6,-15,0,2.75,[.025,.02,.044],true)
 for(let j=0;j<5;j++)disc(0,4.6,-14.95,1.8+j*.19,1.85+j*.19,j%2?amber:violet,true,.7)
 // Lightning print on the rear wall.
 quad([.1,6.1,-14.9],[-1.05,4.4,-14.9],[.23,4.4,-14.9],[.53,5.02,-14.9],lime,.3)
 quad([-.23,4.75,-14.9],[1,4.75,-14.9],[-.62,3,-14.9],[-.26,4.3,-14.9],lime,.3)
 for(let i=0;i<84;i++){
    const x=(i*71%151)/10-7.5,z=-4-(i*19%91)/10,y=1.05+(i*37%31)/100
    box(x,0,z,.39,y,.31,[.073,.07,.11])
    box(x,y,z,.25,.32,.25,[.112,.09,.16])
    if(i%4===0)box(x+.21,y-.15,z,.066,.67,.07,[.13,.1,.19])
    if(i%4===0)box(x+.21,y+.48,z,.075,.04,.09,i%3?lime:violet,.5)
 }
 return g
}
export function projection(aspect){
 const f=1.48
 return new Float32Array([f/aspect,0,0,0, 0,f,0,0, 0,0,-1.002,-1, 0,0,-.1001,0])
}
export function camera(x,y,z,yaw,pitch){
 const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.cos(pitch),b=Math.sin(pitch)
 return new Float32Array([c,s*b,-s*a,0, 0,a,b,0, s,-c*b,c*a,0, -c*x-s*z,-s*b*x-a*y+c*b*z,s*a*x-b*y-c*a*z,1])
}
function build(gl){
 const prog=gl.createProgram()
 for(const [type,code] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
   const shader=gl.createShader(type)
   gl.shaderSource(shader,code); gl.compileShader(shader)
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
   gl.attachShader(prog,shader);gl.deleteShader(shader)
 }
 gl.linkProgram(prog)
 if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error('3D shader unavailable.')
 gl.useProgram(prog)
 const attributes=['xyz','rgb','light'].map(key=>gl.getAttribLocation(prog,key))
 const [v,p,r]=['view','projection','pulse'].map(key=>gl.getUniformLocation(prog,key))
 const fixed=gl.createBuffer(),variable=gl.createBuffer(),mesh=new Float32Array(warehouse().verts)
 gl.bindBuffer(gl.ARRAY_BUFFER,fixed);gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.STATIC_DRAW)
 gl.enable(gl.DEPTH_TEST)
 function draw(buffer,count){
   gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
   attributes.forEach((attr,i)=>{gl.enableVertexAttribArray(attr);gl.vertexAttribPointer(attr,i===2?1:3,gl.FLOAT,false,28,i*12)})
   gl.drawArrays(gl.TRIANGLES,0,count/7)
 }
 let dynamicCount=0
 return {
   update(m,light,height){
     const {box,disc,verts}=geometry()
     const top=height
     box(0,0,-1.28,3.5,top,1.24,[.115,.12,.15])
     box(0,top,-1.28,.64,.05,1.14,ink)
     for(const j of [-1,1]){
       const color=j<0?lime:violet
       disc(j,top+.01,-1.28,0,.52,ink)
       disc(j,top+.02,-1.28,.46,.47,color)
       disc(j,top+.02,-1.28,0,.16,color,false,.3)
       for(let i=0;i<5;i++)box(j*.22,top+.045,-1.7+i*.16,.064,.045,.06,color)
       box(j,top+.02,-.79,.25,.026,.075,m.decks[j<0?'A':'B'].playing?color:frame)
     }
     box(m.cross*.22,top+.055,-.815,.07,.04,.14,[.85,.84,.8])
     for(let i=0;i<42;i++){
       const h=(m.spectrum?.[i*2]||0)/255
       box((i-20.5)*.41,1.4,-13,.28,.06+h*1.8*light,.2,i<21?lime:violet)
     }
     gl.bindBuffer(gl.ARRAY_BUFFER,variable)
     gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(verts),gl.DYNAMIC_DRAW)
     dynamicCount=verts.length
   },
   draw(view,proj,pulse){
    gl.uniformMatrix4fv(v,false,view);gl.uniformMatrix4fv(p,false,proj);gl.uniform1f(r,pulse)
    draw(fixed,mesh.length);draw(variable,dynamicCount)
   },
   dispose(){gl.deleteBuffer(fixed);gl.deleteBuffer(variable);gl.deleteProgram(prog)}
 }
}
export function createVenue(root,{m,s,options,enable,guard,notice}){
 root.innerHTML=`<div class="title"><h2>Warehouse ’96</h2><span class="tag">SIMULATED CROWD · LOCAL</span></div>
 <canvas id="warehouse" tabindex="0" aria-label="Warehouse. Drag to look, use arrows to move."></canvas>
 <div class="row"><button id="recenter">Booth view</button><button id="stepIn">Forward</button><button id="stepOut">Back</button>
 <button id="seated" aria-pressed="false">Seated</button><button id="vr" disabled>Checking VR</button><output id="energy"></output></div>
 <p id="roomInfo">Drag to look. Use arrow keys inside the scene to move. In VR, select on the left or right controller toggles A or B. Squeeze cuts to that side. Use your headset to exit.</p>`
 const get=k=>root.querySelector('#'+k)
 const canvas=get('warehouse'),btn=get('vr')
 let gl=canvas.getContext('webgl',{antialias:true,alpha:false})
 if(!gl){
  get('roomInfo').textContent='WebGL unavailable. The desktop mixer remains active.'
  canvas.hidden=true;root.querySelector('.row').hidden=true
  return {dispose(){}}
 }
 let session=null,ref=null,dead=false,frameId=0,x=0,z=.42,yaw=0,pitch=.18,seat=false,then=0,drag,fx=0
 const scene=build(gl)
 function reset(){x=yaw=0;z=.42;pitch=.18}
 function step(n){z=clamp(z-n*Math.cos(yaw),-12,6);x=clamp(x+n*Math.sin(yaw),-9,9)}
 get('recenter').onclick=reset;get('stepIn').onclick=()=>step(.7);get('stepOut').onclick=()=>step(-.7)
 get('seated').onclick=()=>{seat=!seat;get('seated').setAttribute('aria-pressed',seat)}
 canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY]}
 canvas.onlostpointercapture=()=>{drag=null}
 canvas.onpointermove=e=>{if(drag){yaw+=(drag[0]-e.clientX)*.006;pitch=clamp(pitch+(drag[1]-e.clientY)*.004,-.9,1);drag=[e.clientX,e.clientY]}}
 canvas.onkeydown=e=>{
   if(!e.key.startsWith('Arrow'))return
   e.preventDefault()
   if(e.key==='ArrowLeft')yaw-=.12
   if(e.key==='ArrowRight')yaw+=.12
   if(e.key==='ArrowUp')step(.5)
   if(e.key==='ArrowDown')step(-.5)
 }
 function prepare(){
   const intensity=options.reduced?0:options.intensity
   const d=m.decks[m.cross>0?'B':'A']
   const pos=beatLength(d)?(d.position-d.grid)/beatLength(d):0
   const bass=(m.spectrum?.[1]||0)/255
   const want=intensity*bass*(1+Math.cos(2*Math.PI*pos))*.35
   fx=intensity ? .82*fx+.18*want : 0
   scene.update(m,intensity,seat ? .76 : 1.02)
   get('energy').textContent='Simulated crowd · '+(bass>.68?'Moving':bass>.2?'Listening':'Quiet')
 }
 function desktop(t){
   if(dead)return
   frameId=requestAnimationFrame(desktop)
   if(session||t-then<(options.reduced?180:40))return
   then=t
   const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight)
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,w,h)
   gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
   prepare()
   scene.draw(camera(x,seat?1.27:1.68,z,yaw,pitch),projection(w/h),fx)
 }
 frameId=requestAnimationFrame(desktop)
 function xrFrame(t,frame){
    if(!session||dead)return
    session.requestAnimationFrame(xrFrame)
    const pose=frame.getViewerPose(ref)
    if(!pose)return
    const layer=session.renderState.baseLayer
    gl.bindFramebuffer(gl.FRAMEBUFFER,layer.framebuffer);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    if(t-then>40){prepare();then=t}
    for(const view of pose.views){
      const v=layer.getViewport(view)
      gl.viewport(v.x,v.y,v.width,v.height)
      scene.draw(view.transform.inverse.matrix,view.projectionMatrix,fx)
    }
 }
 btn.textContent='VR unavailable'
 if(navigator.xr && globalThis.XRWebGLLayer && gl.makeXRCompatible){
   navigator.xr.isSessionSupported('immersive-vr').then(ok=>{if(ok&&!dead){btn.textContent='Enter VR';btn.disabled=false}}).catch(()=>{})
 }
 btn.onclick=guard(async()=>{
   if(session)return session.end()
   const audio=enable()
   const current=await navigator.xr.requestSession('immersive-vr',{optionalFeatures:['local-floor']})
   if(dead){await current.end();return}
   current.addEventListener('end',()=>{session=null;btn.textContent='Enter VR';reset()})
   try{
     await audio;await gl.makeXRCompatible()
     ref=await current.requestReferenceSpace('local-floor').catch(async()=>{
       const local=await current.requestReferenceSpace('local')
       return local.getOffsetReferenceSpace(new XRRigidTransform({y:seat?-1.27:-1.68}))
     })
     if(dead){await current.end();return}
     current.updateRenderState({baseLayer:new XRWebGLLayer(current,gl,{framebufferScaleFactor:.85})})
     session=current
     for(const type of ['select','squeeze'])current.addEventListener(type,guard(e=>{
       const hand=e.inputSource.handedness
       if(hand!=='left'&&hand!=='right')return
       const id=hand==='left'?'A':'B'
       if(type==='select')s.action(id,'play',!m.decks[id].playing)
       else s.action('Mix','cross',id==='A'?-1:1)
     }))
     btn.textContent='Exit VR'
     current.requestAnimationFrame(xrFrame)
   }catch(e){await current.end();notice('VR setup failed. Desktop controls remain active.');throw e}
 })
 return {dispose(){dead=true;cancelAnimationFrame(frameId);session?.end().catch(()=>{});scene.dispose()}}
}
