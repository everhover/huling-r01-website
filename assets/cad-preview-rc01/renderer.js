/* CAD-derived visible surface. Internal assembly geometry and STEP are not served. */
let rc01DisplayMesh=null;
function getRC01DisplayMesh(){
 if(rc01DisplayMesh)return rc01DisplayMesh;
 const N=RC01_VISUAL.count,binary=atob(RC01_VISUAL.blob);
 const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0)),v=new DataView(bytes.buffer);
 const positions=new Float32Array(N*3),normals=new Float32Array(N*3),details=new Float32Array(N*3);
 for(let i=0;i<N;i++){
  const p=i*14,o=i*3;
  for(let k=0;k<3;k++){positions[o+k]=v.getInt16(p+2*k,true)/16000;normals[o+k]=v.getInt8(p+6+k)/127;}
  details[o]=v.getUint8(p+9);details[o+1]=v.getInt16(p+10,true)/2048;details[o+2]=v.getInt16(p+12,true)/2048;
 }
 const indices=new Uint16Array(bytes.buffer,N*14);
 return rc01DisplayMesh={positions,normals,details,indices};
}
/* R01 photo study, silver only. Geometry is in units of 9.9 mm.
 * The five supplied photographs define structure; feature sizes remain estimates.
 * No third-party runtime, remote textures or continuous animation loop.
 */
function createRingRenderer(canvas, options = {}) {
  const refined = options.refined === true;
  const renderLocale=document.documentElement.dataset.locale||'zh';
  const finishNames=renderLocale==='en'?{silver:'Mist Silver',black:'Shadow Black',gold:'Gold'}:renderLocale==='ja'?{silver:'ミストシルバー',black:'シャドーブラック',gold:'ゴールド'}:{silver:renderLocale==='zh-Hant'?'霧銀':'雾银',black:'影黑',gold:'金色'};
  const unitMm = 9.9;
  const dimensions = { model: "RC01", widthMm: 7.5, outerDiameterMm: 27.9, innerDiameterMm: 23.2, buttonFaceDiameterMm: 5.0 };
  canvas.dataset.dimensions = JSON.stringify(dimensions);

  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
  if (!gl) {
    const fallback = document.createElement('img');
    fallback.src = 'assets/cad-preview-rc01/silver.png?v=4';
    fallback.alt=renderLocale==='en'?'HULING R01 ring':renderLocale==='ja'?'HULING R01 リング':'乎灵灵 R01 戒指';
    fallback.className = 'ring-fallback';
    canvas.style.visibility = 'hidden';
    canvas.after(fallback);
    canvas.dataset.renderer = 'static-fallback';
    return {
      available: true,
      resize() {},
      draw(view,width,height,led,finish = 'silver') {
        fallback.src = refined ? `assets/cad-preview-rc01/${finish==='black'?'black':'silver'}.png?v=4` : 'assets/r01-silver-fallback.png';
        fallback.alt=`HULING R01 · ${finishNames[finish] || finishNames.silver}`;
        const size=Math.min(width,height)*view.size/.32;
        Object.assign(fallback.style,{
          width:`${size}px`,height:`${size}px`,
          left:`${canvas.offsetLeft+width*view.x-size/2}px`,
          top:`${canvas.offsetTop+height*view.y-size/2}px`,
          opacity:String(view.opacity),transform:canvas.style.transform
        });
      }
    };
  }
  const vertexSource = `
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    attribute vec3 aDetail;
    uniform mat3 uRotation;
    uniform vec2 uViewport;
    uniform vec2 uCenter;
    uniform float uScale;
    uniform float uPress;
    varying vec3 vNormal;
    varying vec3 vPosition;
    varying vec3 vLocal;
    varying vec3 vDetail;
    void main() {
      vec3 local = aPosition;
      // Animate the existing key face and bevel along its radial axis; no added mesh.
      if ((aDetail.x>3.5 && aDetail.x<4.5) || (aDetail.x>11.5 && aDetail.x<12.5)) {
        local -= vec3(cos(.18),sin(.18),0.0) * uPress * .018;
      }
      vec3 p = uRotation * local;
      float camera = 5.0 - p.z;
      vec2 center = vec2(uCenter.x * 2.0 / uViewport.x - 1.0, 1.0 - uCenter.y * 2.0 / uViewport.y);
      vec2 offset = vec2(p.x, -p.y) * uScale * 10.0 / uViewport;
      gl_Position = vec4(center * camera + offset, -p.z * .3, camera);
      vPosition = p;
      vNormal = normalize(uRotation * aNormal);
      vLocal = aPosition;
      vDetail = aDetail;
    }
  `;
  const fragmentSource = `
    precision highp float;
    uniform float uOpacity;
    uniform float uLed;
    uniform float uBlack;
    uniform float uGold;
    varying vec3 vNormal;
    varying vec3 vPosition;
    varying vec3 vLocal;
    varying vec3 vDetail;
    const float PI = 3.14159265359;
    const bool refined = ${refined ? 'true' : 'false'};
    float angularDistance(float a, float b) { return atan(sin(a-b),cos(a-b)); }
    float noise(vec3 p) { return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
    float roundedBox(vec2 p, vec2 b, float r) {
      vec2 q = abs(p)-b+vec2(r);
      return length(max(q,0.0))+min(max(q.x,q.y),0.0)-r;
    }
    vec3 environment(vec3 r, float roughness) {
      if (refined) {
        // Wide scrims integrate the reflection; no bright strips or negative cards.
        float softPower=mix(4.0,2.15,roughness);
        float key=pow(clamp(dot(r,normalize(vec3(-.60,-.63,.86))),0.0,1.0),softPower);
        float bounce=pow(clamp(dot(r,normalize(vec3(.70,.28,.67))),0.0,1.0),softPower*.78);
        float top=pow(clamp(dot(r,normalize(vec3(.08,-.89,-.37))),0.0,1.0),2.45);
        float floorFill=.5+.5*dot(r,normalize(vec3(.18,.84,-.24)));
        return vec3(.100+.53*key+.24*bounce+.23*top+.085*floorFill);
      }
      // Original study lighting stays available to the scroll prototype.
      float broad = pow(max(0.0,dot(r,normalize(vec3(-.6,-.8,1.4)))),mix(90.0,7.0,roughness));
      float strip = exp(-pow((r.x+.39)*mix(28.0,4.0,roughness),2.0)) * smoothstep(-.7,.6,r.z);
      float rim = pow(max(0.0,dot(r,normalize(vec3(.9,.4,.5)))),mix(120.0,10.0,roughness));
      float ceiling = smoothstep(-.35,.7,-r.y);
      return vec3(.13 + .15*ceiling + .95*broad + .62*strip + .42*rim);
    }
    void main() {
      float material = vDetail.x;
      bool buttonRim = material>11.5 && material<12.5;
      bool microphoneRim = material>12.5;
      if (buttonRim) material=1.0;
      if (microphoneRim) material=2.0;
      bool goldCoat = refined && uGold>.5 && (material<.5 || (material>3.5 && material<4.5) || buttonRim || microphoneRim);
      bool blackCoat = refined && uBlack>.5 && (material<.5 || (material>3.5 && material<4.5) || buttonRim || microphoneRim);
      float theta = atan(vLocal.y,vLocal.x);
      // Both holes are present in the trimmed exterior mesh.
      vec3 n=normalize(vNormal);
      if (refined && (material<.5 || (material>3.5 && material<4.5))) {
        vec3 microNormal=vec3(noise(vLocal*360.0),noise(vLocal.yzx*360.0),noise(vLocal.zxy*360.0))-.5;
        n=normalize(n+microNormal*(material<.5?.054:.027));
      }
      vec3 eye=normalize(vec3(0.0,0.0,5.0)-vPosition);
      vec3 reflected=reflect(-eye,n);
      float diffuse=max(0.0,dot(n,normalize(vec3(-.45,-.7,1.2))));
      float fill=max(0.0,dot(n,normalize(vec3(.9,.4,.5))));
      float fresnel=pow(1.0-max(0.0,dot(n,eye)),4.0);
      float roughness=.6;
      vec3 base=vec3(.57,.58,.59);
      if (material>.5 && material<1.5) { roughness=.08; base=vec3(.73,.74,.75); }
      if (material>1.5 && material<2.5) { roughness=.27; base=vec3(.62,.63,.64); }
      if (material>2.5 && material<3.5) { roughness=.7; base=vec3(.045); }
      if (material>3.5 && material<4.5) { roughness=.43; base=vec3(.63,.64,.65); }
      vec3 light=base*(.23+.53*diffuse+.13*fill)+environment(reflected,roughness)*(.32+.18*fresnel);
      if (refined) {
        float cadRim=smoothstep(.277,.342,abs(vLocal.z))*smoothstep(1.06,1.15,length(vLocal.xy));
        roughness=.75;
        if (material>.5 && material<1.5) roughness=.55;
        if (material>1.5 && material<2.5) roughness=mix(.67,.54,cadRim);
        if (material>3.5 && material<4.5) roughness=.68;
        vec3 studioBounce=environment(reflected,roughness)*vec3(.92,.955,1.0);
        float wrapKey=smoothstep(-.25,.95,dot(n,normalize(vec3(-.45,-.65,1.0))));
        float wrapFill=.5+.5*dot(n,normalize(vec3(.9,.36,.55)));
        light=studioBounce+vec3(.025*wrapKey+.014*wrapFill);
        if (material<.5) light=studioBounce*.43+vec3(.145+.175*wrapKey+.044*wrapFill)+fresnel*vec3(.012);
        if (material>.5 && material<1.5) light=studioBounce*.56+vec3(.11+.13*wrapKey+.045*wrapFill);
        if (material>1.5 && material<2.5) light=studioBounce*mix(.44,.52,cadRim)+vec3(.114+.13*wrapKey+.052*wrapFill)+cadRim*.025;
        if (material>3.5 && material<4.5) light=studioBounce*.49+vec3(.145+.183*wrapKey+.035*wrapFill);
        if (material>2.5 && material<3.5) light=vec3(.012);
        if (blackCoat) {
          light=vec3(.014,.016,.018)*(.57+.64*wrapKey+.26*wrapFill)
            +environment(reflected,.84)*.039;
        }
      }
      if (goldCoat) light*=vec3(1.10,.53,.32);
      float grain=noise(vLocal*550.0)-.5;
      if (material<.5 || (material>3.5 && material<4.5)) light+=grain*(blackCoat ? .0028 : (refined ? .038 : .045))*(goldCoat ? vec3(1.10,.53,.32) : vec3(1.0));
      if (material>1.5 && material<2.5) {
        float brushed=sin(vLocal.z*1800.0+sin(theta*500.0))*.0016;
        light+=brushed;
        if (refined) light+=(noise(vec3(theta*160.0,vLocal.z*1900.0,0.0))-.5)*.012;
      }
      if (material>4.5 && material<5.5) {
        // Woven microphone mesh, a dark recessed opening with thin crossing wires.
        vec2 grid=abs(fract(vDetail.yz*72.0)-.5);
        float wire=1.0-smoothstep(.055,.12,min(grid.x,grid.y));
        light=vec3(.035)+vec3(.22)*wire+diffuse*.05;
        if (refined && uBlack>.5) light=vec3(.018)+vec3(.09)*wire+diffuse*.02;
        if (refined && uGold>.5) light=vec3(.09,.045,.012)+vec3(.42,.25,.06)*wire+diffuse*.035;
      }
      if (material>5.5 && material<6.5) light=mix(vec3(.06),vec3(1.0),uLed);
      if (material>6.5 && material<7.5) light=vec3(.012,.018,.023)+environment(reflected,.12)*.08;
      if (material>7.5 && material<8.5) {
        light=vec3(.42,.32,.13)*(.65+.35*diffuse);
        float circuit=step(.8,fract(vDetail.y*10.0))*step(.4,fract(vDetail.z*10.0));
        light+=circuit*.1;
      }
      if (material>8.5 && material<9.5) light=vec3(.025)+environment(reflected,.25)*.025;
      if (material>9.5 && material<10.5) {
        light=vec3(.025,.045,.045)+environment(reflected,.09)*.12;
        light+=vec3(.04,.08,.06)*pow(max(0.0,dot(n,eye)),8.0);
      }
      if (material>10.5) light=vec3(.36)+environment(reflected,.14)*.3;
      if (refined && (material<2.5 || (material>3.5 && material<4.5))) {
        light=light/(vec3(1.0)+light);
        light=pow(max(light,vec3(0.0)),vec3(1.0/2.2));
      } else {
        light=pow(max(light,vec3(0.0)),vec3(.88));
      }
      gl_FragColor=vec4(light*uOpacity,uOpacity);
    }
  `;
  function compile(type, source) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const program=gl.createProgram();
  gl.attachShader(program,compile(gl.VERTEX_SHADER,vertexSource));
  gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const {positions,normals,details,indices}=getRC01DisplayMesh();
  const attributes=[['aPosition',positions],['aNormal',normals],['aDetail',details]];
  for(const [name,values] of attributes) {
    const buffer=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(values),gl.STATIC_DRAW);
    const location=gl.getAttribLocation(program,name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location,3,gl.FLOAT,false,0,0);
  }
  const elementBuffer=gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,elementBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  const uniforms={};
  for(const name of ['uRotation','uViewport','uCenter','uScale','uOpacity','uPress','uLed','uBlack','uGold']) uniforms[name]=gl.getUniformLocation(program,name);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.clearColor(0,0,0,0);
  // Identical rotation convention to the original scroll trajectory.
  function rotation(rx,ry,rz) {
    const cx=Math.cos(rx),sx=Math.sin(rx),cy=Math.cos(ry),sy=Math.sin(ry),cz=Math.cos(rz),sz=Math.sin(rz);
    return new Float32Array([cz*cy,sz*cy,-sy,cz*sy*sx-sz*cx,sz*sy*sx+cz*cx,cy*sx,cz*sy*cx+sz*sx,sz*sy*cx-cz*sx,cy*cx]);
  }
  const elementCount=indices.length;
  canvas.dataset.renderer='webgl-rc01-cad';
  return {
    available: true,
    resize() { gl.viewport(0,0,canvas.width,canvas.height); },
    draw(view,width,height,led,finish = 'silver') {
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix3fv(uniforms.uRotation,false,rotation(view.rx,view.ry,view.rz));
      gl.uniform2f(uniforms.uViewport,width,height);
      gl.uniform2f(uniforms.uCenter,width*view.x,height*view.y);
      gl.uniform1f(uniforms.uScale,Math.min(width,height)*view.size);
      gl.uniform1f(uniforms.uOpacity,view.opacity);
      gl.uniform1f(uniforms.uPress,view.press || 0);
      gl.uniform1f(uniforms.uLed,Number(led) || 0);
      gl.uniform1f(uniforms.uBlack,refined && finish === 'black' ? 1 : 0);
      gl.uniform1f(uniforms.uGold,refined && finish === 'gold' ? 1 : 0);
      gl.drawElements(gl.TRIANGLES,elementCount,gl.UNSIGNED_SHORT,0);
    }
  };
}
