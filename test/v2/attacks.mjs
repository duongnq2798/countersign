import * as L from './lib.mjs';import {kit} from './kit.mjs';const {V,f,Z,ADDR:A,hex,k,enc,rpc}=L;
const ver=process.argv[2]||'1.5.0';const K=await kit(ver);const {G,H,S,g,E}=K;
const now=BigInt((await rpc('eth_getBlockByNumber',['latest',false])).timestamp),D=86400n,T0=now;
const a=L.mlKey(),b=L.mlKey(),c=L.okxKey('0x00000000000000000000000000000000000000c1'),evil=L.mlKey(),paper=L.slhKey(),evilPaper=L.slhKey(),paper2=L.slhKey(),n1=L.mlKey();
const P=K.policy(2,[a,b,c],paper),P1=K.policy(1,[a],paper),N=K.policy(1,[n1],paper2),X=K.policy(1,[evil],evilPaper);
const SHOP='0x0000000000000000000000000000000000005405',THIEF='0x00000000000000000000000000000000000bad00',PQ='PostQuantumApprovalRequired',GS=['GS013','0x',PQ,'WrongHandler','ModulesPossible','UnknownSafe'];
const pay={to:SHOP,v:1n},off={to:S,d:f('setGuard',[Z])},cfg=p=>({to:G,d:g('configure',[p.addr])}),cd=async(...x)=>K.pq(...x);
const setup=[K.at(T0),['ok','create Safe',K.PF,K.create],['ok','enroll 2-of-3 phones (one OKX account) + paper',G,P.enroll()],['ok','enroll 1-of-1',G,P1.enroll()],['ok','enroll replacement',G,N.enroll()],['ok','thief enrolls own keys (harmless)',G,X.enroll()]];
const on=async(p=P)=>[...setup,['ok','install',S,await K.exec(K.install(p),0n)],['ok','level',G,g('level',[S]),r=>BigInt(r)===(K.is150?2n:1n)]];
const isP=p=>r=>BigInt('0x'+r.slice(2,66))===BigInt(p);
const h1=K.hash(pay,1n);
await K.run('theft with owner keys, forged and misused proofs',[...await on(),
 [PQ,'ATTACK owners only',S,await K.exec(pay,1n)],[PQ,'ATTACK remove guard',S,await K.exec(off,1n)],[PQ,'ATTACK swap keys',S,await K.exec(cfg(X),1n)],
 ['BadSignature','ATTACK one phone of two',S,await cd(pay,1n,P,a)],
 ['BadSignature','ATTACK same phone claiming two seats',S,await K.exec(pay,1n,V.concat(['0x03',hex(L.FOREVER,{size:6}),a.sign(K.dig(P.addr,'Transaction',h1)),a.sign(K.dig(P.addr,'Transaction',h1))]))],
 ['BadSignature','ATTACK seat 8 that does not exist',S,await K.exec(pay,1n,V.concat(['0x80',hex(L.FOREVER,{size:6}),evil.sign(K.dig(P.addr,'Transaction',h1))]))],
 ['BadSignature','ATTACK all-zero paper / junk proof',S,await K.exec(pay,1n,'0x00'+'ff'.repeat(6+7856))],
 ['BadSignature','ATTACK thief policy proof',S,await cd(pay,1n,X,evil)],
 ['BadSignature','ATTACK proof for another amount',S,await K.exec({to:SHOP,v:2n},1n,P.proof('Transaction',h1,[a,b]))],
 ['BadSignature','ATTACK refusal reused as approval',S,await K.exec(pay,1n,P.proof('Refuse',h1,[a,b]))],
 ['Expired','ATTACK expired proof',S,await cd(pay,1n,P,[a,b],Number(T0-1n))],
 ['BadSignature','ATTACK expiry extended by relayer',S,await (async()=>{const p=P.proof('Transaction',h1,[a,b],Number(T0-1n));return K.exec(pay,1n,V.concat(['0x'+p.slice(2,4),hex(L.FOREVER,{size:6}),'0x'+p.slice(16)]))})()],
 ['ok','two phones: pays in ONE transaction',S,await cd(pay,1n,P,[a,b])],
 ['GS026','ATTACK replay',S,await cd(pay,1n,P,[a,b])],
 ['ok','phone + OKX account',S,await cd(pay,2n,P,[b,c])],['ok','paper alone',S,await cd(pay,3n,P,paper)]]);

const rnd=n=>hex(L.rnd(n)),fz=[];for(let i=0;i<14;i++){const x={to:V.getAddress(V.pad(rnd(12),{size:20})),v:BigInt(i),d:i?rnd(i*37):'0x',op:0,sg:BigInt(i%3)*50000n,bg:BigInt(i)*7n,gp:0n,gt:rnd(20),rr:rnd(20)};fz.push(['ok','fuzz '+i,S,await cd(x,BigInt(i+1),P1,a)])}
await K.run('locally built hash equals the Safe hash on random transactions',[...await on(P1),...fz]);

{const h=K.hash(pay,1n),h2=K.hash(pay,2n),h3=K.hash(pay,3n),hs=[h,h2,h3],bs=k(V.concat(hs));
await K.run('stored approvals, refusals, ranks',[...await on(),
 ['ok','one signature set approves three payments',G,g('approve',[S,hs,P.proof('Transactions',bs,[a,b])])],
 ['ok','pays 1',S,await K.exec(pay,1n)],['ok','record removed',G,g('decision',[S,h]),r=>BigInt(r)===0n],
 ['BadSignature','ATTACK one phone refuses with wrong key',G,g('refuse',[S,h2,P.proof('Refuse',h2,evil)])],
 ['ok','one phone refuses 2',G,g('refuse',[S,h2,P.proof('Refuse',h2,a)])],[PQ,'2 is blocked',S,await K.exec(pay,2n)],
 ['Refused','quorum tail also blocked',S,await cd(pay,2n,P,[a,b])],['Refused','ATTACK resubmit old batch approval',G,g('approve',[S,hs,P.proof('Transactions',bs,[a,b])])],
 ['ok','paper outranks the refusing phone',S,await cd(pay,2n,P,paper)],
 ['ok','paper stores approval of 3',G,g('approve',[S,[h3],P.proof('Transaction',h3,paper)])],
 ['ok','ATTACK phones overwrite it to weaken it',G,g('approve',[S,[h3],P.proof('Transaction',h3,[a,b],Number(T0+5n))])],['ok','phone refuses 3',G,g('refuse',[S,h3,P.proof('Refuse',h3,a)])],
 ['ok','paper approval still stands',S,await K.exec(pay,3n)],
 ['ok','stored approval with expiry',G,g('approve',[S,[K.hash(pay,4n)],P.proof('Transaction',K.hash(pay,4n),[a,b],Number(T0+3600n))])],K.at(T0+3601n),[PQ,'it expires',S,await K.exec(pay,4n)]])}

{const h=K.hash(pay,1n),pr=(w,u)=>g('approve',[S,[h],P.proof('Transaction',h,w,Number(u))]),until=u=>['ok','approved until day '+(u-T0)/D,G,g('decision',[S,h]),r=>(BigInt(r)&(2n**48n-1n))===u],short=pr(paper,T0+D),long=pr(paper,T0+30n*D);
await K.run('review: an older approval cannot shorten a newer one',[...await on(),['ok','phones approve for 40 days',G,pr([a,b],T0+40n*D)],['ok','paper replaces it, 1 day',G,short],until(T0+D),['ok','paper again, 30 days',G,long],until(T0+30n*D),
 ['ok','ATTACK stranger replays the 1-day paper approval',G,short],until(T0+30n*D),K.at(T0+2n*D),['ok','owners pay on day 2',S,await K.exec(pay,1n)]]);
await K.run('review: paper approvals can still be renewed and refused',[...await on(),['ok','paper, 1 day',G,short],K.at(T0+2n*D),['ok','expired: phones may approve',G,pr([a,b],T0+5n*D)],until(T0+5n*D),['ok','paper, 30 days',G,long],until(T0+30n*D),
 ['ok','paper refuses',G,g('refuse',[S,h,P.proof('Refuse',h,paper)])],[PQ,'blocked',S,await K.exec(pay,1n)],['Refused','ATTACK replay the paper approval',G,long]])}

const q=(s,p=Z)=>K.esc(p,s);const vet=(P0,fl,w)=>g('veto',[S,P0.proof('Veto',V.pad(hex(fl)),w)]);
await K.run('escape: thief holds ALL owner keys',[...await on(),K.at(T0+D),
 ['BadOwnerSignatures','ATTACK one owner starts the clock',G,await K.esc(Z,T0,[E[0]])],['BadPolicy','ATTACK queue unenrolled policy',G,await K.esc(THIEF,T0)],
 ['ok','thief queues removal',G,await q(T0)],['AlreadyQueued','twice',G,await q(T0)],
 K.at(T0+9n*D),[PQ,'ATTACK after 7 days, Safe was active',S,await K.exec(off,1n)],
 K.at(T0+20n*D),['ok','team pays normally, nobody watching',S,await cd(pay,1n,P,[a,b])],
 K.at(T0+31n*D),[PQ,'ATTACK escape was silently voided',S,await K.exec(off,2n)],['BadOwnerSignatures','ATTACK replay old owner signatures',G,await q(T0)],
 ['ok','thief queues again',G,await q(T0+20n*D)],K.at(T0+49n*D),['BadSignature','ATTACK old-floor veto',G,vet(P,T0,a)],['ok','one phone vetoes',G,vet(P,T0+20n*D,a)],['BadSignature','veto replay',G,vet(P,T0+20n*D,a)],
 K.at(T0+51n*D),[PQ,'ATTACK vetoed escape',S,await K.exec(off,2n)],['ok','thief queues third time',G,await q(T0+49n*D)],
 K.at(T0+57n*D),['ok','team rescues funds (owners + phones)',S,await cd({to:SHOP,v:5n},2n,P,[a,b])],K.at(T0+59n*D),[PQ,'ATTACK third escape',S,await K.exec(off,3n)]]);
await K.run('escape: hostile phone, team has only owner keys',[...await on(P1),K.at(T0+60n*D),
 ['ok','owners queue new keys',G,await K.esc(N.addr,T0)],['ok','hostile phone vetoes',G,vet(P1,T0,a)],
 K.at(T0+61n*D),['ok','queue again',G,await K.esc(N.addr,T0+60n*D)],K.at(T0+67n*D),['ok','vetoes again',G,vet(P1,T0+60n*D,a)],
 K.at(T0+90n*D+1n),['ok','queue again',G,await K.esc(N.addr,T0+67n*D)],['VetoPowerEnded','ATTACK veto forever',G,vet(P1,T0+67n*D,a)],
 [PQ,'too early',S,await K.exec(cfg(N),1n)],K.at(T0+97n*D+2n),
 [PQ,'ATTACK ripe escape with refund',S,await K.exec({...cfg(N),bg:10n**6n,gp:10n**10n,rr:THIEF},1n)],[PQ,'ATTACK ripe escape with safeTxGas',S,await K.exec({...cfg(N),sg:1n},1n)],[PQ,'ATTACK different target',S,await K.exec(cfg(X),1n)],[PQ,'ATTACK escape as delegatecall',S,await K.exec({...cfg(N),op:1},1n)],
 ['ok','owners install new keys, 37 days after first veto',S,await K.exec(cfg(N),1n)],['BadSignature','old phone is dead',S,await cd(pay,2n,P1,a)],['ok','new phone pays',S,await cd(pay,2n,N,n1,undefined,1)]]);
await K.run('escape windows and leaving',[...await on(P1),K.at(T0+40n*D),['ok','queue removal',G,await q(T0)],['AlreadyQueued','an open request cannot be swapped for another',G,await K.esc(N.addr,T0)],K.at(T0+54n*D+1n),[PQ,'expired unused',S,await K.exec(off,1n)],
 ['ok','queue again',G,await q(T0)],K.at(T0+62n*D),['ok','leave',S,await K.exec(off,1n)],['ok','state gone',G,g('state',[S]),isP(0)],['ok','level 0',G,g('level',[S]),r=>BigInt(r)===0n],['ok','owners pay',S,await K.exec(pay,2n)],
 ['NotProtected','ATTACK queue while off',G,await q(0n)],['ok','reinstall',S,await K.exec(K.batch([[S,f('setGuard',[G])],[G,g('configure',[P1.addr])]]),3n)],[PQ,'ATTACK old removal revived',S,await K.exec(off,4n)],[PQ,'ATTACK old key change revived',S,await K.exec(cfg(N),4n)]]);

await K.run('review: an announced exit that lapsed cannot be announced again by a stranger',[...await on(P1),K.at(T0+40n*D),...await (async()=>{const once=await q(T0);return [['ok','owners announce, then change their mind',G,once],['ok','pending',G,g('pendingEscape',[S]),r=>BigInt('0x'+r.slice(66))===T0+47n*D],K.at(T0+54n*D+1n),['ok','lapsed: none pending',G,g('pendingEscape',[S]),r=>BigInt(r)===0n],['Expired','ATTACK stranger replays the public signatures',G,once]]})(),
 ['Expired','a signature good for more than 7 days',G,await K.esc(Z,T0,undefined,T0+70n*D)],['BadOwnerSignatures','ATTACK stretched deadline',G,await (async()=>{const x=V.decodeFunctionData({abi:K.CS.abi,data:await K.esc(Z,T0)}).args;return g('queueEscape',[x[0],x[1],x[2]-1,x[3]])})()],['ok','owners can announce another',G,await K.esc(N.addr,T0)],
 K.at(T0+55n*D),['ok','veto',G,vet(P1,T0,a)],['ok','vetoed: none pending',G,g('pendingEscape',[S]),r=>BigInt(r)===0n]]);
{const data=V.concat(['0x1901',L.k('0x01'),L.k('0x02')]),mh=k(data),sm=V.hashTypedData({domain:{chainId:196,verifyingContract:S},primaryType:'SafeMessage',types:{SafeMessage:[{type:'bytes',name:'message'}]},message:{message:mh}}),os=await K.osig(sm),old=s=>V.encodeFunctionData({abi:V.parseAbi(['function isValidSignature(bytes,bytes) view returns (bytes4)']),args:[data,s]});
await K.run('review: a protected Safe can sign as owner of an older Safe',[...await on(P1),['ok','owners + phone',S,old(V.concat([os,K.tail(P1.proof('Message',mh,a))])),r=>r.startsWith('0x20c13b0b')],['ok','ATTACK owners only',S,old(os),r=>r.startsWith('0xffffffff')]])}

{const tok=A.USDT0,sb=(t,to,x)=>({to:G,d:g('setPayee',[t,to,x,0,50000])});
await K.run('budgets and nonce griefing',[...await on(P1),[PQ,'ATTACK owners set own budget',S,await K.exec(sb(Z,THIEF,10n**18n),1n)],['NotProtected','stranger sets budget',G,g('setPayee',[Z,THIEF,1n,0,50000])],
 ['ok','approved: 5 wei/day to shop',S,await cd(sb(Z,SHOP,5n),1n,P1,a)],['ok','pay 3 without phone',S,await K.exec({to:SHOP,v:3n},2n)],[PQ,'ATTACK over limit',S,await K.exec({to:SHOP,v:3n},3n)],[PQ,'ATTACK other recipient',S,await K.exec({to:THIEF,v:1n},3n)],
 [PQ,'ATTACK zero-value to burn nonces',S,await K.exec({to:SHOP,v:0n},3n)],[PQ,'ATTACK with calldata',S,await K.exec({to:SHOP,v:1n,d:'0x00'},3n)],[PQ,'ATTACK delegatecall',S,await K.exec({to:SHOP,v:1n,op:1},3n)],[PQ,'ATTACK refund',S,await K.exec({to:SHOP,v:1n,bg:1n,gp:1n,rr:THIEF},3n)],
 ['ok','thief burns a nonce with 1 wei',S,await K.exec({to:SHOP,v:1n},3n)],K.at(T0+5n),['ok','phone vetoes: budgets freeze',G,vet(P1,T0,a)],[PQ,'ATTACK burn another nonce',S,await K.exec({to:SHOP,v:1n},4n)],
 ['ok','rescue at known nonce',S,await cd({to:SHOP,v:9n},4n,P1,a)],K.at(T0+D+9n),['ok','budget works again',S,await K.exec({to:SHOP,v:5n},5n)],['ok','rotate keys',S,await cd(cfg(N),6n,P1,a)],[PQ,'budgets gone after rotation',S,await K.exec({to:SHOP,v:1n},7n)]])
 const slot=k(enc(['address','uint256'],[S,51n]));const usdt={[A.USDT0]:{stateDiff:{[slot]:V.pad(hex(5000000n))}}};
 const sep=await rpc('eth_call',[{to:tok,data:f('DOMAIN_SEPARATOR')},'latest']);const auth=[S,THIEF,1000000n,0n,now+D*3n,rnd(32)];
 const ah=k(V.concat(['0x1901',sep,k(enc(['bytes32','address','address','uint256','uint256','uint256','bytes32'],[k(V.stringToHex('TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)')),...auth]))]));
 const sm=V.hashTypedData({domain:{chainId:196,verifyingContract:S},primaryType:'SafeMessage',types:{SafeMessage:[{type:'bytes',name:'message'}]},message:{message:ah}}),os=await K.osig(sm);const twa=s=>f('transferWithAuthorization',[...auth,s]);const bal=(w,x)=>['ok','balance check',tok,f('balanceOf',[w]),r=>BigInt(r)===x];
 const b0=BigInt(await rpc('eth_call',[{to:tok,data:f('balanceOf',[THIEF])},'latest']));
 const pr=P1.proof('Message',ah,a);
 await K.run('USDT0: budget transfer and signed (EIP-3009) transfer',[...await on(P1),['ok','approved: 2 USDT0/day to shop',S,await cd(sb(tok,SHOP,2000000n),1n,P1,a)],['ok','USDT0 without phone',S,await K.exec({to:tok,d:f('transfer',[SHOP,1500000n])},2n)],[PQ,'ATTACK over',S,await K.exec({to:tok,d:f('transfer',[SHOP,600000n])},3n)],[PQ,'ATTACK dirty address',S,await K.exec({to:tok,d:V.concat(['0xa9059cbb01',V.slice(f('transfer',[SHOP,1n]),5)])},3n)],
  ['TetherToken: invalid signature','ATTACK owners-only signed transfer',tok,twa(os)],['TetherToken: invalid signature','ATTACK phone without owners',tok,twa(V.concat([await K.osig(sm,[E[0]]),K.tail(pr)]))],['TetherToken: invalid signature','ATTACK tx proof as message',tok,twa(V.concat([os,K.tail(P1.proof('Transaction',ah,a))]))],
  ['ok','owners + phone signed transfer works off-chain',tok,twa(V.concat([os,K.tail(pr)]))],bal(THIEF,b0+1000000n)],usdt)}

{const M=A.ROGUE,en=K.batch([[S,f('enableModule',[M])]]),hd=K.batch([[S,f('setFallbackHandler',[A.DH])]]);
const slot0=V.numberToHex(0n);
await K.run('approver tricked into breaking the Safe',[...await on(P1),[K.is150?'ok':GS,'approved batch that enables a module'+(K.is150?' (harmless on 1.5.0)':''),S,await cd(en,1n,P1,a)],
 ...(K.is150?[]:[['ok','(burn nothing)',S,await cd(pay,1n,P1,a)]]),[['GS013','module refused'],'ATTACK module moves funds',M,f('go',[S,THIEF])],
 ['WrongHandler','approved batch that restores the old handler',S,await cd(hd,2n,P1,a)],['WrongHandler','same, direct call',S,await cd({to:S,d:f('setFallbackHandler',[A.DH])},2n,P1,a)],
 ['*','approved delegatecall that swaps the Safe code',S,await cd({to:M,op:1,d:f('setSlot',[0n,BigInt(M)])},2n,P1,a)],
 ...(K.is150?[['ModulesPossible','approved removal of module guard only',S,await cd({to:S,d:f('setModuleGuard',[Z])},2n,P1,a)]]:[]),
 [['GS013','0x',PQ],'ATTACK unapproved payment nested in approved batch',S,await cd(K.batch([[S,await K.exec({to:THIEF,v:7n},3n)]]),2n,P1,a)],
 ['ok','approved payment nested in approved batch',S,await cd(K.batch([[SHOP,'0x',0,4n],[G,(await cd(pay,3n,P1,a)).data]]),2n,P1,a)]]);
const plant={to:M,op:1,d:f('plant',[M])};
await K.run('module hidden before setup',[K.at(T0),['ok','create',K.PF,K.create],['ok','enroll',G,P1.enroll()],['ok','old delegatecall hides a module',S,await K.exec(plant,0n)],['ok','install succeeds: module invisible',S,await K.exec(K.install(P1),1n)],
 [K.is150?'module refused':'ok',(K.is150?'ATTACK hidden module steals':'KNOWN LIMIT hidden module still steals, level says 1'),M,f('go',[S,THIEF])],['ok','level',G,g('level',[S]),r=>BigInt(r)===(K.is150?2n:1n)]]);
const FS='0x00000000000000000000000000000000000fa4e0',FP=K.policy(1,[a],paper,FS),dup=K.policy(2,[a,a],paper),home='0x00000000000000000000000000000000000b0d0e';
const other=K.policy(1,[a],paper,V.getAddress('0xc6231f23ed545e226f15bba502fbc3f89720a19f'));
await K.run('setup abuse',[...setup,['ok','enroll fake Safe',G,FP.enroll()],['UnknownSafe','ATTACK contract that imitates a Safe',FS,V.encodeFunctionData({abi:K.out.t.FakeSafe.abi,functionName:'go',args:[G,FP.addr]})],
 ['BadPolicy','ATTACK one phone enrolled twice for 2-of-2',G,dup.enroll()],['BadSignature','unproven phone key',G,K.policy(1,[b],paper).enroll(paper,[evil])],['BadSignature','unproven paper key',G,K.policy(1,[b],paper).enroll(evilPaper)],
 ['ok','enroll twice is harmless',G,P.enroll()],[['GS013','0x','BadPolicy'],'ATTACK home-made policy contract',S,await K.exec(K.install({addr:home}),0n)],['ok','other enroll',G,other.enroll()],[['GS013','0x','BadPolicy'],'ATTACK policy of another Safe',S,await K.exec(K.install(other),0n)],
 [['GS013','0x','WrongHandler'],'install without the handler',S,await K.exec(K.batch([[S,f('setGuard',[G])],...(K.is150&&!K.mig?[[S,f('setModuleGuard',[G])]]:[]),[G,g('configure',[P1.addr])]]),0n)],
 ['ok','install',S,await K.exec(K.install(P1),0n)],['*','ATTACK stranger calls configure through the Safe fallback',S,g('configure',[X.addr])],['ok','policy unchanged',G,g('state',[S]),isP(P1.addr)],['UnknownSafe','stranger calls configure',G,g('configure',[X.addr])]],
 {[home]:{code:P1.code},[FS]:{code:'0x'+K.out.t.FakeSafe.evm.deployedBytecode.object}})}
console.log(`\n[${ver}] ${K.stats().join('/')} passed`);process.exit(K.stats()[0]===K.stats()[1]?0:1);
