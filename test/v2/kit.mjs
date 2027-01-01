import * as L from './lib.mjs'; const {V,rpc,k,hex,enc,Z,ADDR:A,f}=L;
export async function kit(version,{clock=true,src=L.src}={}){
 const mig=version==='mig',out=L.compile(src,clock),CS=out.c.Countersign,HD=out.c.CountersignHandler,DR=out.t.Driver;
 const F='0x00000000000000000000000000000000000f1234',G=V.getContractAddress({from:F,nonce:0n}),H=V.getContractAddress({from:G,nonce:1n});
 const gCode=await rpc('eth_call',[{from:F,data:'0x'+CS.evm.bytecode.object},'latest']);
 if(!gCode.includes(H.slice(2).toLowerCase()))throw Error('handler address not as predicted');
 let h=HD.evm.deployedBytecode.object;for(const refs of Object.values(HD.evm.deployedBytecode.immutableReferences))for(const {start,length} of refs)h=h.slice(0,start*2)+V.pad(G).slice(2)+h.slice((start+length)*2);
 const hCode='0x'+h;
 const E=[1,2,3].map(()=>L.privateKeyToAccount(hex(L.rnd(32)))).sort((a,b)=>BigInt(a.address)<BigInt(b.address)?-1:1);
 // CS_FACTORY and CS_SINGLETON run the same suite on another deployment of that version.
 const PF=process.env.CS_FACTORY||(version==='1.3.0'?A.PF130:version==='1.5.0'?A.PF150:A.PF141),sing=process.env.CS_SINGLETON||L.SING[mig?'1.4.1':version],is150=mig||version==='1.5.0';
 const create=f('createProxyWithNonce',[sing,f('setup',[E.map(e=>e.address),2n,Z,'0x',A.DH,Z,0n,Z]),1n]);
 const S=V.getAddress('0x'+(await rpc('eth_call',[{to:PF,data:create},'latest'])).slice(-40));
 const g=(functionName,args)=>V.encodeFunctionData({abi:CS.abi,functionName,args});
 const dom=(verifyingContract)=>({chainId:196,verifyingContract});
 const ACT={Enroll:0,Transaction:1,Transactions:2,Message:3,Refuse:4,Veto:5};
 const dig=(policy,a,subject,until=L.FOREVER,safe=S,gen=0)=>V.hashTypedData({domain:dom(G),primaryType:'Decision',types:{Decision:[{type:'address',name:'safe'},{type:'address',name:'policy'},{type:'uint32',name:'generation'},{type:'uint8',name:'action'},{type:'bytes32',name:'subject'},{type:'uint48',name:'validUntil'}]},message:{safe,policy,generation:gen,action:ACT[a],subject,validUntil:until}});
 const policy=(t,keys,paper,safe=S,sort=true)=>{if(sort)keys=[...keys].sort((a,b)=>BigInt(a.hash)<BigInt(b.hash)?-1:1);
  const body=V.concat([safe,hex(t,{size:1}),hex(keys.length,{size:1}),paper.pk,...keys.flatMap(q=>[q.okx,q.pk])]);
  const len=V.size(body)+1,init=V.concat(['0x61',hex(len,{size:2}),'0x80600a3d393df300',body]);
  const addr=V.getContractAddress({opcode:'CREATE2',from:G,salt:V.pad('0x0'),bytecode:init});
  const p={t,keys,paper,addr,body,code:V.concat(['0x00',body]),safe};
  p.proof=(a,subject,who,until=L.FOREVER,gen=0)=>{const m=dig(addr,a,subject,until,safe,gen);if(who===paper||who.paper)return V.concat(['0x00',hex(until,{size:6}),who.sign(m)]);
   const list=[].concat(who).map(q=>({q,i:Math.max(0,keys.indexOf(q))})).sort((x,y)=>x.i-y.i);return V.concat([hex(list.reduce((b,x)=>b|1<<x.i,0),{size:1}),hex(until,{size:6}),...list.map(x=>x.q.sign(m))])};
  p.enroll=(px=paper,ks=keys)=>{const m=dig(addr,'Enroll',V.pad('0x0'),0,safe);return g('enroll',[body,V.concat([px.sign(m),...ks.map(q=>q.sign(m))])])};
  return p};
 const hash=(x,nonce)=>V.hashTypedData({domain:dom(S),primaryType:'SafeTx',types:L.TYPES,message:{to:x.to,value:x.v||0n,data:x.d||'0x',operation:x.op||0,safeTxGas:x.sg||0n,baseGas:x.bg||0n,gasPrice:x.gp||0n,gasToken:x.gt||Z,refundReceiver:x.rr||Z,nonce}});
 const tail=p=>V.concat([p,hex(V.size(p),{size:2}),'0x43537632']);
 const osig=async(h,who=[E[0],E[1]])=>V.concat(await Promise.all(who.map(e=>e.sign({hash:h}))));
 // With a proof the call goes to Countersign.execute; without, straight to the Safe. `h` lets a test claim another hash.
 const exec=async(x,nonce,proof,h=hash(x,nonce))=>{const c=f('execTransaction',[x.to,x.v||0n,x.d||'0x',x.op||0,x.sg||0n,x.bg||0n,x.gp||0n,x.gt||Z,x.rr||Z,await osig(hash(x,nonce))]);return proof?{to:G,data:g('execute',[S,h,proof,c])}:c};
 const pq=async(x,nonce,p,who,until,gen=0)=>exec(x,nonce,p.proof('Transaction',hash(x,nonce),who,until,gen));
 const batch=cs=>({to:cs.some(c=>c[2]===1)?'0x38869bf66a61cF6bDB996A6aE40D5853Fd43B526':A.MS,op:1,d:f('multiSend',[V.concat(cs.map(([to,d,op=0,v=0n])=>V.concat([hex(op,{size:1}),to,V.pad(hex(v)),V.pad(hex(V.size(d))),d])))])});
 const install=p=>batch([...(mig?[[A.MIG,f('migrateL2Singleton'),1]]:[]),[S,f('setFallbackHandler',[H])],[S,f('setGuard',[G])],...(is150?[[S,f('setModuleGuard',[G])]]:[]),[G,g('configure',[p.addr])]]);
 let clk=0n;const esc=async(newPolicy,since,who,deadline=clk+604800n)=>g('queueEscape',[S,newPolicy,Number(deadline),await osig(V.hashTypedData({domain:dom(G),primaryType:'Escape',types:{Escape:[{type:'address',name:'safe'},{type:'address',name:'newPolicy'},{type:'uint256',name:'since'},{type:'uint48',name:'deadline'}]},message:{safe:S,newPolicy,since,deadline}}),who)]);
 const at=t=>(clk=BigInt(t))&&['ok','',A.CLOCK,V.pad(hex(t))];
 let bad=0,n=0;const errAbi=[...CS.abi,...V.parseAbi(['error Error(string)'])];
 async function run(title,steps,over={}){
  const data=V.encodeFunctionData({abi:DR.abi,functionName:'run',args:[steps.map(s=>s[3].data?s[3]:({to:s[2],data:s[3]}))]});
  const res=await rpc('eth_call',[{from:'0x1111111111111111111111111111111111111111',to:A.DRV,data,gas:'0x5f5e100'},'latest',{[A.DRV]:{code:'0x'+DR.evm.deployedBytecode.object},[G]:{code:gCode,nonce:'0x2'},[H]:{code:hCode},[A.CLOCK]:{code:'0x'+out.t.Clock.evm.deployedBytecode.object},[A.ROGUE]:{code:'0x'+out.t.Rogue.evm.deployedBytecode.object},[S]:{balance:hex(10n**18n)},...over}]);
  console.log(`\n[${version}] ${title}`);
  V.decodeFunctionResult({abi:DR.abi,functionName:'run',data:res}).forEach((q,i)=>{const [want,label,,,chk]=steps[i];if(!label&&q.ok)return;let why='';if(!q.ok)try{const e=V.decodeErrorResult({abi:errAbi,data:q.ret});why=e.errorName==='Error'?e.args[0]:e.errorName}catch{why=q.ret.slice(0,42)}
   const pass=want==='ok'?q.ok&&(!chk||chk(q.ret)):!q.ok&&(want==='*'||[].concat(want).includes(why));n++;if(!pass)bad++;console.log(`${pass?'pass':'FAIL'} ${q.ok?'runs   ':'refused'} ${String(q.gas).padStart(8)} ${label}${why?` (${why})`:''}${pass?'':` <-- expected ${want}`}`)})}
 return {CS,G,H,gCode,hCode,E,S,PF,create,is150,mig,g,dig,policy,hash,tail,osig,exec,pq,batch,install,esc,at,run,out,stats:()=>[n-bad,n]};
}
