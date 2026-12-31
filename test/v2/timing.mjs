import * as L from './lib.mjs';import {kit} from './kit.mjs';const {V,f,Z,ADDR:A,hex}=L;const ver=process.argv[2];
const K=await kit(ver),{S,G,g,E}=K,D=86400n,T0=1800000000n,PQ='PostQuantumApprovalRequired';const a=L.mlKey(),n1=L.mlKey(),paper=L.slhKey(),P=K.policy(1,[a],paper),N=K.policy(1,[n1],L.slhKey());
const SHOP='0x0000000000000000000000000000000000005405',pay={to:SHOP,v:1n},off={to:S,d:f('setGuard',[Z])};
const on=[K.at(T0),['ok','create',K.PF,K.create],['ok','enroll',G,P.enroll()],['ok','enroll new',G,N.enroll()],['ok','install',S,await K.exec(K.install(P),0n)]];
const vet=(fl,until)=>g('veto',[S,P.proof('Veto',V.pad(hex(fl)),a,until)]);
// 1. a contract as owner: its signature lives in the dynamic area, next to our tail
const C='0x00000000000000000000000000000000000c0de1',add=V.encodeFunctionData({abi:V.parseAbi(['function addOwnerWithThreshold(address,uint256)']),args:[C,2n]});
const csig=(h,tail)=>E[0].sign({hash:h}).then(s=>{const parts=[[BigInt(C),V.concat([V.pad(C),V.pad(hex(130n)),'0x00'])],[BigInt(E[0].address),s]].sort((x,y)=>x[0]<y[0]?-1:1);return V.concat([...parts.map(p=>p[1]),V.pad(hex(5n)),'0x1122334455',tail||'0x'])});
const h2=K.hash(pay,2n),ex=sig=>f('execTransaction',[SHOP,1n,'0x',0,0n,0n,0n,Z,Z,sig]);
await K.run('contract owner next to the tail',[...on,['ok','add a contract owner',S,await K.pq({to:S,d:add},1n,P,a)],[PQ,'no proof',S,ex(await csig(h2))],['ok','contract signature + ML-DSA proof',G,g('execute',[S,h2,P.proof('Transaction',h2,a),ex(await csig(h2))])]],{[C]:{code:'0x5f3560e01c60e01b5f5260205ff3'}});
// 2. hostile phone uses one payment the owners had already signed to reset the veto clock: bounded, not endless
await K.run('hostile phone resets the clock with a pre-signed payment',[...on,K.at(T0+60n*D),['ok','queue',G,await K.esc(N.addr,T0)],['ok','veto',G,vet(T0)],K.at(T0+89n*D),['ok','phone executes an old owner-signed payment',S,await K.pq(pay,1n,P,a)],
 K.at(T0+90n*D),['ok','queue',G,await K.esc(N.addr,T0+89n*D)],K.at(T0+118n*D),['ok','veto',G,vet(T0+89n*D)],K.at(T0+148n*D+1n),['ok','queue',G,await K.esc(N.addr,T0+118n*D)],['VetoPowerEnded','veto over',G,vet(T0+118n*D)],K.at(T0+155n*D+2n),['ok','owners win',S,await K.exec({to:G,d:g('configure',[N.addr])},2n)]]);
// 3. watchtower: a veto signed in advance can only say no
const cap=vet(T0,Number(T0+400n*D));
await K.run('pre-signed veto held by a watcher',[...on,K.at(T0+200n*D),['ok','thief queues removal on a dormant Safe',G,await K.esc(Z,T0)],K.at(T0+206n*D),['ok','watcher submits the stored veto',G,cap],K.at(T0+208n*D),[PQ,'ATTACK escape',S,await K.exec(off,1n)],['BadSignature','one use only',G,cap],
 ['BadSignature','ATTACK watcher turns it into an approval',S,await K.exec(pay,1n,P.proof('Veto',V.pad(hex(T0)),a))]]);
console.log(K.stats().join('/'),ver);
process.exit(K.stats()[0]===K.stats()[1]?0:1);
