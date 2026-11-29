// Compare the old and updated shader, with an old-vs-old control.
// Derivatives already vary at the outer two-pixel rim; stable pixels and all dk=0 pixels must match exactly.
import assert from 'node:assert/strict';import fs from 'node:fs';import {launch} from './browser-support.mjs';
const source=fs.readFileSync('tools/globe-news/earth-gl.js','utf8'),start=source.indexOf('`precision highp float;')+1,end=source.indexOf('`;',start);
const next=source.slice(start,end),before=fs.readFileSync('tests/fixtures/earth-fragment-before.glsl','utf8');
const browser=await launch();try{const page=await browser.newPage();const result=await page.evaluate(({before,next})=>{
 const canvas=document.createElement('canvas');canvas.width=canvas.height=96;const gl=canvas.getContext('webgl',{preserveDrawingBuffer:true,antialias:false});if(!gl)throw Error('WebGL unavailable; pixel equivalence not verified');
 const derivative=!!gl.getExtension('OES_standard_derivatives'),prefix=derivative?'#extension GL_OES_standard_derivatives : enable\n#define DER 1\n':'';
 function shader(type,text){const s=gl.createShader(type);gl.shaderSource(s,text);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
 function program(fragment){const p=gl.createProgram();gl.attachShader(p,shader(gl.VERTEX_SHADER,'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'));gl.attachShader(p,shader(gl.FRAGMENT_SHADER,prefix+fragment));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p;}
 const programs=[program(before),program(before),program(next)],buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
 const names=['dayT','nightT','dDay','dRel','dNight','dImp'];names.forEach((name,i)=>{const texture=gl.createTexture();gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,texture);const data=new Uint8Array(4*4*4);for(let n=0;n<16;n++){data[n*4]=(n*31+i*23)%256;data[n*4+1]=(n*47+i*17)%256;data[n*4+2]=(n*19+i*41)%256;data[n*4+3]=255;}gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,4,4,0,gl.RGBA,gl.UNSIGNED_BYTE,data);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);});
 let cases=0,maxDifference=0,maxInteriorDifference=0,maxNoDetailDifference=0,maxControlInteriorDifference=0,maxControlRimDifference=0;const detail=[];
 for(const dk of [0,.5,1])for(const light of [0,1])for(const radius of [40,88])for(const rotation of [0,1]){
  const outputs=[];for(const p of programs){gl.useProgram(p);const loc=name=>gl.getUniformLocation(p,name);names.forEach((name,i)=>gl.uniform1i(loc(name),i));gl.uniform2f(loc('res'),96,96);gl.uniform3f(loc('g'),48,48,radius);gl.uniform2f(loc('rot'),rotation,.4);gl.uniform3f(loc('sun'),-.7,.8,.6);gl.uniform1f(loc('dpr'),1);gl.uniform1f(loc('nf'),.5);gl.uniform4f(loc('dbb'),-1.6,-1.6,1.6,1.6);gl.uniform1f(loc('fx'),1);gl.uniform1f(loc('dk'),dk);gl.uniform1f(loc('zw'),dk);gl.uniform1f(loc('lt'),light);gl.uniform3fv(loc('hot'),new Float32Array(72));const a=gl.getAttribLocation(p,'p');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);gl.viewport(0,0,96,96);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);const pixels=new Uint8Array(96*96*4);gl.readPixels(0,0,96,96,gl.RGBA,gl.UNSIGNED_BYTE,pixels);outputs.push(pixels);if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL rendering error');}
  let difference=0;
  for(let n=0;n<outputs[0].length;n++){
    const delta=Math.abs(outputs[0][n]-outputs[2][n]),control=Math.abs(outputs[0][n]-outputs[1][n]);difference=Math.max(difference,delta);
    const pixel=Math.floor(n/4),x=pixel%96+.5-48,y=Math.floor(pixel/96)+.5-48,r=Math.hypot(x,y);
    // The original derivative shader is itself unstable in the outer two-pixel rim.
    // Keep an original-vs-original control and compare every stable interior/outside pixel exactly.
    if(r<radius-2||r>radius+2){maxInteriorDifference=Math.max(maxInteriorDifference,delta);maxControlInteriorDifference=Math.max(maxControlInteriorDifference,control);}
    else maxControlRimDifference=Math.max(maxControlRimDifference,control);
  }
  detail.push({dk,light,radius,rotation,difference});maxDifference=Math.max(maxDifference,difference);if(dk===0)maxNoDetailDifference=Math.max(maxNoDetailDifference,difference);cases++;
 }
 return{cases,derivative,maxDifference,maxInteriorDifference,maxNoDetailDifference,maxControlInteriorDifference,maxControlRimDifference};
},{before,next});assert.equal(result.cases,24);assert.equal(result.maxNoDetailDifference,0,'The no-detail image must be pixel-identical');assert.equal(result.maxControlInteriorDifference,0,'The original shader control must match on stable pixels');assert.equal(result.maxInteriorDifference,0,'Stable interior pixels must be identical, including active detail');console.log(JSON.stringify(result));}finally{await browser.close();}
