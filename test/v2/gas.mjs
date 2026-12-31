// Full transaction gas through eth_estimateGas on synthetic but realistic state (state overrides), v1 calibrated against mainnet receipts.
import * as L from './lib.mjs';import {kit} from './kit.mjs';const {V,f,Z,ADDR:A,hex,k,enc,rpc}=L;
import fs from 'node:fs';
const w=x=>V.pad(hex(BigInt(x))),ms=(key,slot)=>k(enc(['uint256','uint256'],[BigInt(key),BigInt(slot)]));
const now=BigInt((await rpc('eth_getBlockByNumber',['latest',false])).timestamp);
const FROM='0x1111111111111111111111111111111111111111',SHOP=V.getAddress('0x00000000000000000000000000000000dec0de01');
const rows=[];const est=async(name,to,data,ov)=>{if(data.data)({to,data}=data);const g=BigInt(await rpc('eth_estimateGas',[{from:FROM,to,data},'latest',ov]));const b=V.hexToBytes(data);let t=0;for(const x of b)t+=x?4:1;const fl=21000+10*t;rows.push([name,Number(g),fl,b.length]);console.log(String(g).padStart(9),'floor',String(fl).padStart(7),name)};
const SENT=1n;
for(const ver of (process.argv[2]||'1.4.1').split(',')){
 const K=await kit(ver,{clock:false});const {G,H,S,g,E}=K;const is15=ver==='1.5.0';
 const proxy=await rpc('eth_call',[{data:V.decodeAbiParameters([{type:'bytes'}],await rpc('eth_call',[{to:K.PF,data:V.toFunctionSelector('proxyCreationCode()')},'latest']))[0]+V.pad(L.SING[ver]).slice(2)},'latest']);
 const slot0=String(V.pad('0x0'));const own=[SENT,...E.map(e=>BigInt(e.address)),SENT];
 const safeState=(guard,handler,nonce)=>{const d={[slot0]:w(L.SING[ver]),[ms(1,1)]:w(1),[w(3)]:w(3),[w(4)]:w(2),[w(5)]:w(nonce),['0x6c9a6c4a39284e37ed1cf53d337577d14212a4870fb976a4366c693b939918d5']:w(handler)};for(let i=0;i<4;i++)d[ms(own[i],2)]=w(own[i+1]);
  if(BigInt(guard)){d['0x4a204f620c8c5ccdca3fd54d003badd85ba500436a431f0cbda4f558c93c34c8']=w(guard);if(is15&&guard===G)d['0xb104e0b93118902c651344349b610029d694cfdec91c589c91ebafbcd0289947']=w(guard)}
  return{code:proxy,stateDiff:d,balance:hex(10n**18n)}};
 const a=L.mlKey(),b=L.mlKey(),c=L.mlKey(),n1=L.mlKey(),paper=L.slhKey();const P1=K.policy(1,[a],paper),P2=K.policy(2,[a,b,c],paper),N=K.policy(1,[n1],paper);
 const slotN=l=>BigInt(K.CS.storageLayout.storage.find(s=>s.label===l).slot);
 const st=(p,extra={})=>({[G]:{code:K.gCode,stateDiff:{[ms(S,slotN('state'))]:V.concat([hex(0,{size:4}),hex(now-86400n,{size:4}),hex(0,{size:4}),p.addr]),...extra}},[H]:{code:K.hCode},[p.addr]:{code:p.code},[N.addr]:{code:N.code},[S]:safeState(G,H,7),[SHOP]:{balance:'0x1'}});
 const pay={to:SHOP,v:1n},h=K.hash(pay,7n);const plain={[S]:safeState(Z,A.DH,7),[SHOP]:{balance:'0x1'}};
 console.log('\nSafe',ver);
 await est('no guard: plain 2-of-3 OKB payment',S,await K.exec(pay,7n),plain);
 if(ver!=='1.5.0'||true){ // v1 baseline, live mainnet contract
  const VG='0x6107ADE0C3179612F175A7c323131B4d1afE3a05',VH='0xae9be5b357df07bbb5081cfc8326f606dee7c66d';const C1=JSON.parse(fs.readFileSync(new URL('../../web/src/contracts.json',import.meta.url))).Countersign;
  const pub=a.pk,mk=k(pub),id=k(enc(['address','bytes32','bytes32','address'],[S,mk,paper.pk,Z]));const ptr='0x000000000000000000000000000000000000d47a';
  const nest=(x,y,s)=>k(V.concat([w(y),k(V.concat([w(x),w(s)]))]));const cs=k(V.concat([id,w(0)]));
  const d1={[cs]:w(ptr),[w(BigInt(cs)+1n)]:paper.pk,[ms(S,1)]:id,[ms(S,3)]:w(1)};
  const ov=(extra={})=>({[VG]:{stateDiff:{...d1,...extra}},[ptr]:{code:V.concat(['0x00',pub])},[S]:safeState(VG,VH,7),[SHOP]:{balance:'0x1'}});
  const dg=(act,v)=>k(enc(['string','uint256','address','address','bytes32','bytes32','bytes32'],['Countersign/v1',196n,VG,S,id,k(V.stringToHex(act)),v]));const g1=(functionName,args)=>V.encodeFunctionData({abi:C1.abi,functionName,args});
  await est('v1 ML-DSA approve (mainnet receipt 156,060)',VG,g1('approve',[S,h,0,a.sign(dg('APPROVE',h))]),ov());
  await est('v1 SLH approve (mainnet receipt 337,910)',VG,g1('approve',[S,h,1,paper.sign(dg('APPROVE',h))]),ov());
  await est('v1 payment after approval (receipt 89,117, was 2-of-2)',S,await K.exec(pay,7n),ov({[nest(id,h,2)]:w(1)}));
 }
 await est('v2 pay + ML-DSA proof, ONE tx (1 phone)',S,await K.pq(pay,7n,P1,a),st(P1));
 await est('v2 pay + 2-of-3 phones, ONE tx',S,await K.pq(pay,7n,P2,[a,b]),st(P2));
 await est('v2 pay + paper key, ONE tx',S,await K.pq(pay,7n,P1,paper),st(P1));
 const usdt={to:A.USDT0,d:f('transfer',[SHOP,1000000n])},us={[A.USDT0]:{stateDiff:{[k(enc(['address','uint256'],[S,51n]))]:w(5000000),[k(enc(['address','uint256'],[SHOP,51n]))]:w(1)}}};
 await est('v2 USDT0 + ML-DSA proof, ONE tx',S,await K.pq(usdt,7n,P1,a),{...st(P1),...us});
 const roll=K.batch(Array.from({length:10},(_,i)=>[V.getAddress(w(BigInt(SHOP)+BigInt(i)).replace('0x'+'0'.repeat(24),'0x')),'0x',0,1n]));
 await est('v2 payroll: 10 OKB payments in MultiSend, ONE proof',S,await K.pq(roll,7n,P1,a),{...st(P1),...Object.fromEntries(Array.from({length:10},(_,i)=>[V.getAddress(w(BigInt(SHOP)+BigInt(i)).replace('0x'+'0'.repeat(24),'0x')),{balance:'0x1'}]))});
 const bals=Object.fromEntries(Array.from({length:10},(_,i)=>[V.getAddress(w(BigInt(SHOP)+BigInt(i)).replace('0x'+'0'.repeat(24),'0x')),{balance:'0x1'}]));
 const hs=n=>Array.from({length:n},(_,i)=>K.hash(pay,BigInt(7+i)));
 for(const n of [1,2,3,4,5,10]){const q=hs(n);await est(`v2 approve ahead: ${n} transaction(s), one signature`,G,g('approve',[S,q,n===1?P1.proof('Transaction',q[0],a):P1.proof('Transactions',k(V.concat(q)),a)]),st(P1))}
 await est('v2 payment after approval ahead',S,await K.exec(pay,7n),st(P1,{[k(V.concat([h,k(V.concat([w(P1.addr),w(slotN('decisions'))]))]))]:w(L.FOREVER)}));
 const ruleWord=cap=>V.concat(['0x00','0x01',hex(50000,{size:3}),hex(0,{size:3}),hex(1n,{size:12}),hex(cap,{size:12})]);
 const rs=id=>k(V.concat([id,w(slotN('rules'))])),bud=rs(k(enc(['address','uint256','address','address'],[S,0n,Z,SHOP]))),ord=x=>rs(k(enc(['address','uint256','address','uint256','bytes32','uint8'],[S,0n,x.to,x.v||0n,k(x.d),x.op])));
 await est('v2 payment inside a budget, no phone',S,await K.exec(pay,7n),st(P1,{[bud]:ruleWord(1000n)}));
 await est('no guard: payroll of 10',S,await K.exec(roll,7n),{...plain,...bals});
 await est('v2 payroll of 10 on a standing order, no phone',S,await K.exec(roll,7n),{...st(P1,{[ord(roll)]:ruleWord(100n)}),...bals});
 await est('v2 rotate keys, ONE tx (phone)',S,await K.pq({to:G,d:g('configure',[N.addr])},7n,P1,a),st(P1));
 await est('v2 veto',G,g('veto',[S,P1.proof('Veto',w(now-86400n),a)]),st(P1));
 await est('v2 queue escape',G,await K.esc(Z,now-86400n,undefined,now+6n*86400n),st(P1));
 await est('v2 enroll 1 phone + paper (v1 receipt 756,607)',G,P1.enroll(),{[G]:{code:K.gCode,nonce:'0x2'}});
 await est('v2 enroll 3 phones + paper',G,P2.enroll(),{[G]:{code:K.gCode,nonce:'0x2'}});
 await est('v2 turn on (v1 receipt 185,519)',S,await K.exec(K.install(P1),7n),{[G]:{code:K.gCode},[H]:{code:K.hCode},[P1.addr]:{code:P1.code},[S]:safeState(Z,A.DH,7)});
}
