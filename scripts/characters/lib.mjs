import './shim.mjs';import fs from 'fs';import * as THREE from 'three';import {FBXLoader} from 'three/examples/jsm/loaders/FBXLoader.js';
export {THREE};
export function load(f){const b=fs.readFileSync(f);const g=new FBXLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'');g.updateMatrixWorld(true);return g}
/** flat tris in world bind space, metres */
export function avatar(f){
 const g=load(f);const ms=[];g.traverse(o=>{if(o.isSkinnedMesh)ms.push(o)});
 const m=ms.sort((a,b)=>b.geometry.attributes.position.count-a.geometry.attributes.position.count)[0];
 const G=m.geometry,P=G.attributes.position,N=G.attributes.normal,U=G.attributes.uv,I=G.attributes.skinIndex,W=G.attributes.skinWeight;
 const mw=m.matrixWorld,nm=new THREE.Matrix3().getNormalMatrix(mw);
 const mats=(Array.isArray(m.material)?m.material:[m.material]).map(x=>x.name);
 const V=[];const v=new THREE.Vector3();
 for(let i=0;i<P.count;i++){v.fromBufferAttribute(P,i).applyMatrix4(mw).multiplyScalar(.01);const p=v.toArray();v.fromBufferAttribute(N,i).applyMatrix3(nm).normalize();const n=v.toArray();
  const w=[];for(let k=0;k<4;k++){const q=W.getComponent(i,k);if(q>0)w.push([m.skeleton.bones[I.getComponent(i,k)].name.replace('Bip01_',''),q])}
  V.push({p,n,uv:[U.getX(i),U.getY(i)],w})}
 const T=[];for(const gr of G.groups.length?G.groups:[{start:0,count:P.count,materialIndex:0}])for(let i=gr.start;i<gr.start+gr.count;i+=3)T.push({v:[i,i+1,i+2],m:mats[gr.materialIndex]});
 return{g,mesh:m,V,T,mats,others:ms.slice(1).map(x=>x.name)}}
export function islands(A,pred=()=>true){ // connected by position+uv
 const id=new Map(),par=[];const find=x=>{while(par[x]!==x)x=par[x]=par[par[x]];return x};
 const key=v=>v.p.map(x=>Math.round(x*2e4)).join()+'|'+v.uv.map(x=>Math.round(x*8192)).join();
 const vid=A.V.map(v=>{const k=key(v);if(!id.has(k)){id.set(k,par.length);par.push(par.length)}return id.get(k)});
 const T=A.T.filter(pred);for(const t of T){const a=find(vid[t.v[0]]);par[find(vid[t.v[1]])]=a;par[find(vid[t.v[2]])]=a}
 const out=new Map();for(const t of T){const r=find(vid[t.v[0]]);if(!out.has(r))out.set(r,[]);out.get(r).push(t)}
 return[...out.values()].sort((a,b)=>b.length-a.length)}
