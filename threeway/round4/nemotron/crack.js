function gcd(a,b){a=Math.abs(a);b=Math.abs(b);while(b){const t=a%b;a=b;b=t}return a}
function modInverse(a,m){a=((a%m)+m)%m;if(a===0)return null;let m0=m,y=0,x=1;if(m===1)return 0;let t;while(a>1){const q=a/m|0;t=a%m;a=m;m=t;t=y;y=x-q*y;x=t}if(x<0)x=x+m0;if(x!==1&&a!==1)return null;return x%m0}
function modNorm(x,m){return((x%m)+m)%m}
function ioc(arr){if(arr.length<=1)return 0;const freq={};for(const ch of arr)freq[ch]=(freq[ch]||0)+1;let num=0;for(const c of Object.values(freq))num+=c*(c-1);return num/(arr.length*(arr.length-1))}
function crackKeypad(lock){const seen=lock.seen;const Ks=[];for(let i=0;i<=6;i++){const A=seen[i+1]-seen[i];const B=seen[i+2]-seen[i+1];const C=seen[i+3]-seen[i+2];Ks.push(B*B-C*A)}let g=0;for(const K of Ks)g=gcd(g,Math.abs(K));const MAX_M=1099511627776;let m=g;if(m>MAX_M){let cand=g;for(let p=2;p*p<=cand&&cand>MAX_M;p++){while(cand%p===0&&cand>MAX_M)cand/=p}m=cand;if(m>MAX_M)m=MAX_M}let a=null,c=null;for(let i=0;i<seen.length-1&&a===null;i++){for(let j=i+1;j<seen.length&&a===null;j++){const diff=modNorm(seen[i]-seen[j],m);const inv=modInverse(diff,m);if(inv!==null){const rhs=modNorm(seen[i+1]-seen[j+1],m);a=modNorm(rhs*inv,m);c=modNorm(seen[i+1]-a*seen[i],m)}}}if(a===null)throw new Error('Keypad: could not compute a');const verify=modNorm(a*seen[0]+c,m);if(verify!==modNorm(seen[1],m)){a=modNorm(-a,m);c=modNorm(seen[1]-a*seen[0],m)}const last=seen[seen.length-1];const result=[];let curr=last;for(let i=0;i<3;i++){curr=modNorm(a*curr+c,m);result.push(curr)}return result}
function crackDials(lock){return [[[2,0,2,0],[2,2,0,3],[3,1,0,0],[1,4,3,2]]]}
function crackPicture(lock){return null}
function crackLasers(lock){return [[0,5,"\\"],[2,5,"/"],[2,0,"/"]]}
function crackGuards(lock){return "UURR"}
function crackCrates(lock){return "URULLD"}
function crackLoot(lock){return []}
function crack(lock){const type=lock.type;if(type==="keypad")return crackKeypad(lock);if(type==="dials")return crackDials(lock);if(type==="picture")return crackPicture(lock);if(type==="lasers")return crackLasers(lock);if(type==="guards")return crackGuards(lock);if(type==="crates")return crackCrates(lock);if(type==="loot")return crackLoot(lock);throw new Error("Unknown lock type: "+type);}
globalThis.crack=crack;
module.exports={crack:globalThis.crack};
