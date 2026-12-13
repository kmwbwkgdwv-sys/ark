import {M,MAT} from './engine/geom.js';
const tau=2*Math.PI;
export function resource(g,id){
  if(id==='wood'){
    for(const [x,y,z,l,r] of [[-.045,0,0,.18,.052],[.05,.003,.012,.166,.046],[.004,.079,-.012,.167,.049]]){
      g.mat=M(MAT.BARK,.78);
      g.tube([[x,y,z-l],[x-.004,y+.006,z],[x,y,z+l]],[r*.94,r*1.02,r],0x704329,null,0,14);
      g.mat=M(MAT.WOODY,.35);
      for(const side of [-1,1]){
        const Z=z+side*(l+.001);
        g.cyl(r*.88,r*.88,.002,0xeec285,{x,y,z:Z,rx:side*Math.PI/2},0,16);
        for(const size of [.23,.48,.71]){
          const ring=Array.from({length:19},(_,i)=>[x+r*(.055+size*Math.cos(tau*i/18)),y+r*size*.92*Math.sin(tau*i/18),Z+side*.0024]);
          g.tube(ring,ring.map(()=>.00135),0xa26940,null,0,4);
        }
      }
    }
    g.mat=M(MAT.ROPE,.55);
    for(const z of [-.083,-.071,.07,.082]){
      const ring=Array.from({length:25},(_,i)=>[.101*Math.cos(tau*i/24),.031+.096*Math.sin(tau*i/24),z]);
      g.tube(ring,ring.map(()=>.006),0xc19963,null,0,6);
    }
  }else if(id==='crystal'){
    g.mat=M(MAT.CRYSTAL,.83);
    for(let i=0;i<7;i++){
      const a=i*tau/6,h=i===0?.21:.096+.038*Math.cos(i*2),r=i?.023:.036;
      g.tube([[0,0,0],[0,h*.75,0],[0,h,0]],[r,r*.93,.0008],[0xa7faff,0x52b6ce,0x81dbef][i%3],{x:i?.04*Math.cos(a):0,z:i?.04*Math.sin(a):0,rz:i?-.51*Math.cos(a):0,rx:i?.51*Math.sin(a):0},0,6,0x368fae,true,1);
    }
  }else if(id==='ingot'){
    g.mat=M(MAT.METAL,.23);
    for(const [x,y] of [[-.047,0],[.047,0],[0,.056]]){
      g.box(.09,.055,.195,0x909da5,{x,y:y+.0275});g.box(.084,.006,.188,0xc4d1d1,{x,y:y+.055});
      for(const z of [-.03,0,.03])g.box(.036,.001,.006,0x526168,{x,y:y+.0583,z,ry:.4});
    }
  }else return false;
  g.mat=0;return true;
}
